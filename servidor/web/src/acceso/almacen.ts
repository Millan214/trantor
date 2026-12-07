import { constants } from "node:fs";
import { open, rename, unlink } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { CREAR_NUEVO, ErrorDeCarpeta, comprobarCarpeta, leerSinEnlaces } from "./carpeta.js";
import { sanearNombre } from "./nombres.js";
import { FORMATO_ID, INACTIVIDAD_MS, VIDA_MS, generarId, generarToken, hashDeToken } from "./tokens.js";

export class ErrorDeAlmacen extends Error {}

export const MAXIMO_ACTIVOS = 20;
const ARCHIVO = "dispositivos.json";
export const MAXIMO_GUARDADOS = 1000;
const HORA_MS = 60 * 60 * 1000;
const PURGA_MS = 30 * 24 * HORA_MS;
const HASH = /^[0-9a-f]{64}$/;
const MOTIVOS = ["revocado", "caducado"] as const;

export type MotivoDeBaja = (typeof MOTIVOS)[number];

export interface Dispositivo {
  id: string;
  nombre: string;
  hash: string;
  creado: number;
  ultimoUso: number;
  baja: { fecha: number; motivo: MotivoDeBaja } | null;
}

export type Comprobacion =
  | { estado: "valido"; dispositivo: Dispositivo }
  | { estado: "caducado"; dispositivo: Dispositivo; pendiente: boolean }
  | { estado: "revocado" }
  | { estado: "desconocido" };

export interface Creado {
  dispositivo: Dispositivo;
  token: string;
}

export function caducaEn(dispositivo: Dispositivo): number {
  return Math.min(dispositivo.creado + VIDA_MS, dispositivo.ultimoUso + INACTIVIDAD_MS);
}

export function vigente(dispositivo: Dispositivo, ahora: number): boolean {
  return dispositivo.baja === null && ahora < caducaEn(dispositivo);
}

function copia(dispositivo: Dispositivo): Dispositivo {
  return { ...dispositivo, baja: dispositivo.baja === null ? null : { ...dispositivo.baja } };
}

function entero(valor: unknown): valor is number {
  return Number.isSafeInteger(valor) && (valor as number) >= 0;
}

function clavesExactas(valor: unknown, claves: string[]): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) && Object.keys(valor).sort().join(",") === claves.join(",");
}

function bajaValida(baja: unknown): boolean {
  if (baja === null) return true;
  return clavesExactas(baja, ["fecha", "motivo"]) && entero(baja.fecha) && MOTIVOS.includes(baja.motivo as MotivoDeBaja);
}

function dispositivoValido(valor: unknown): valor is Dispositivo {
  if (!clavesExactas(valor, ["baja", "creado", "hash", "id", "nombre", "ultimoUso"])) return false;
  const { id, nombre, hash, creado, ultimoUso, baja } = valor;
  return (
    typeof id === "string" && FORMATO_ID.test(id) && typeof nombre === "string" && sanearNombre(nombre) === nombre &&
    typeof hash === "string" && HASH.test(hash) && entero(creado) && entero(ultimoUso) && ultimoUso >= creado && bajaValida(baja)
  );
}

function analizar(texto: string): Dispositivo[] {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    datos = undefined;
  }
  const valido =
    clavesExactas(datos, ["dispositivos", "version"]) && datos.version === 1 && Array.isArray(datos.dispositivos) &&
    datos.dispositivos.length <= MAXIMO_GUARDADOS && datos.dispositivos.every(dispositivoValido);
  if (!valido) throw new ErrorDeAlmacen(`${ARCHIVO} está corrupto; la web no arranca hasta que se arregle o se borre (y entonces hay que volver a emparejar)`);
  const dispositivos = (datos as { dispositivos: Dispositivo[] }).dispositivos;
  const ids = new Set(dispositivos.map((dispositivo) => dispositivo.id));
  const hashes = new Set(dispositivos.map((dispositivo) => dispositivo.hash));
  if (ids.size !== dispositivos.length || hashes.size !== dispositivos.length) {
    throw new ErrorDeAlmacen(`${ARCHIVO} está corrupto: tiene dispositivos repetidos; la web no arranca`);
  }
  return dispositivos.map(copia);
}

function finDe(dispositivo: Dispositivo): number {
  return dispositivo.baja === null ? caducaEn(dispositivo) : dispositivo.baja.fecha;
}

function purgar(dispositivos: Dispositivo[], ahora: number): Dispositivo[] {
  const recientes = dispositivos.filter((dispositivo) => ahora - finDe(dispositivo) <= PURGA_MS);
  const sobrantes = recientes.length - MAXIMO_GUARDADOS;
  if (sobrantes <= 0) return recientes;
  const fuera = new Set(
    recientes
      .filter((dispositivo) => !vigente(dispositivo, ahora))
      .sort((a, b) => finDe(a) - finDe(b))
      .slice(0, sobrantes),
  );
  return recientes.filter((dispositivo) => !fuera.has(dispositivo));
}

export class AlmacenDeDispositivos {
  private cola: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly carpeta: string,
    private dispositivos: Dispositivo[],
  ) {}

  static async abrir(carpeta: string): Promise<AlmacenDeDispositivos> {
    try {
      await comprobarCarpeta(carpeta);
      const texto = await leerSinEnlaces(join(carpeta, ARCHIVO));
      return new AlmacenDeDispositivos(carpeta, texto === null ? [] : analizar(texto));
    } catch (error) {
      if (error instanceof ErrorDeCarpeta) throw new ErrorDeAlmacen(error.message);
      throw error;
    }
  }

  activos(ahora: number): Dispositivo[] {
    return this.dispositivos.filter((dispositivo) => vigente(dispositivo, ahora)).map(copia);
  }

  comprobar(token: unknown, ahora: number): Comprobacion {
    const hash = hashDeToken(token);
    const dispositivo = hash === null ? undefined : this.dispositivos.find((candidato) => candidato.hash === hash);
    if (dispositivo === undefined) return { estado: "desconocido" };
    if (dispositivo.baja?.motivo === "revocado") return { estado: "revocado" };
    if (dispositivo.baja?.motivo === "caducado") return { estado: "caducado", dispositivo: copia(dispositivo), pendiente: false };
    if (!vigente(dispositivo, ahora)) return { estado: "caducado", dispositivo: copia(dispositivo), pendiente: true };
    return { estado: "valido", dispositivo: copia(dispositivo) };
  }

  crear(nombre: string, ahora: number): Promise<Creado | null> {
    return this.crearSi(nombre, ahora, (activos) => activos < MAXIMO_ACTIVOS);
  }

  crearPrimero(nombre: string, ahora: number): Promise<Creado | null> {
    return this.crearSi(nombre, ahora, (activos) => activos === 0);
  }

  async tocar(id: string, ahora: number): Promise<void> {
    const necesita = (): boolean => {
      const dispositivo = this.dispositivos.find((candidato) => candidato.id === id);
      return dispositivo !== undefined && vigente(dispositivo, ahora) && ahora - dispositivo.ultimoUso >= HORA_MS;
    };
    if (!necesita()) return;
    await this.cambiar(ahora, (dispositivos) => {
      if (!necesita()) return null;
      return dispositivos.map((dispositivo) => (dispositivo.id === id ? { ...dispositivo, ultimoUso: ahora } : dispositivo));
    });
  }

  async darDeBaja(id: string, motivo: MotivoDeBaja, ahora: number): Promise<Dispositivo | null> {
    let dadoDeBaja: Dispositivo | null = null;
    await this.cambiar(ahora, (dispositivos) => {
      const objetivo = dispositivos.find((dispositivo) => dispositivo.id === id);
      if (objetivo === undefined || objetivo.baja !== null) return null;
      dadoDeBaja = { ...objetivo, baja: { fecha: ahora, motivo } };
      const nuevo = dadoDeBaja;
      return dispositivos.map((dispositivo) => (dispositivo.id === id ? nuevo : dispositivo));
    });
    return dadoDeBaja === null ? null : copia(dadoDeBaja);
  }

  private async crearSi(nombre: string, ahora: number, condicion: (activos: number) => boolean): Promise<Creado | null> {
    let creado: Creado | null = null;
    await this.cambiar(ahora, (dispositivos) => {
      if (!condicion(dispositivos.filter((dispositivo) => vigente(dispositivo, ahora)).length)) return null;
      const token = generarToken();
      const dispositivo: Dispositivo = { id: generarId(), nombre: sanearNombre(nombre), hash: hashDeToken(token) ?? "", creado: ahora, ultimoUso: ahora, baja: null };
      creado = { dispositivo: copia(dispositivo), token };
      return [...dispositivos, dispositivo];
    });
    return creado;
  }

  private cambiar(ahora: number, cambio: (dispositivos: Dispositivo[]) => Dispositivo[] | null): Promise<void> {
    const tarea = async (): Promise<void> => {
      const nuevos = cambio(this.dispositivos.map(copia));
      if (nuevos === null) return;
      const purgados = purgar(nuevos, ahora);
      await this.escribir(purgados);
      this.dispositivos = purgados;
    };
    const resultado = this.cola.then(tarea, tarea);
    this.cola = resultado.catch(() => undefined);
    return resultado;
  }

  private async escribir(dispositivos: Dispositivo[]): Promise<void> {
    const destino = join(this.carpeta, ARCHIVO);
    const temporal = join(this.carpeta, `.${ARCHIVO}.${randomBytes(6).toString("hex")}.tmp`);
    const archivo = await open(temporal, CREAR_NUEVO, 0o600);
    try {
      try {
        await archivo.writeFile(JSON.stringify({ version: 1, dispositivos }), "utf8");
        await archivo.sync();
      } finally {
        await archivo.close();
      }
      await rename(temporal, destino);
    } catch (error) {
      await unlink(temporal).catch(() => undefined);
      throw error;
    }
    const carpeta = await open(this.carpeta, constants.O_RDONLY);
    try {
      await carpeta.sync();
    } finally {
      await carpeta.close();
    }
  }
}
