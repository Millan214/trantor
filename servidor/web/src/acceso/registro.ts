import { open, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { ESCRIBIR_AL_FINAL, comprobarCarpeta, leerSinEnlaces } from "./carpeta.js";
import { sanearNombre } from "./nombres.js";
import { FORMATO_ID } from "./tokens.js";

export const EVENTOS = [
  "solicitado",
  "emparejado",
  "aprobado",
  "rechazado",
  "revocado",
  "caducado",
  "identidad-rechazada",
  "origen-rechazado",
] as const;
export const DETALLES = ["primero", "libre", "aprobado", "propio", "otro", "codigo", "decision"] as const;
export const MAXIMO_VISIBLES = 50;

export type Evento = (typeof EVENTOS)[number];
export type Detalle = (typeof DETALLES)[number];

export interface Suceso {
  fecha: string;
  evento: Evento;
  dispositivo?: string;
  nombre?: string;
  detalle?: Detalle;
  suprimidos?: number;
}

export interface DatosDeSuceso {
  dispositivo?: string;
  nombre?: string;
  detalle?: Detalle;
}

export interface OpcionesDeRegistro {
  salida: (linea: string) => void;
  limiteBytes?: number;
}

const ARCHIVO = "registro.jsonl";
const LIMITE_BYTES = 1024 * 1024;
const PAUSA_DE_RECHAZOS_MS = 60_000;
const RECHAZOS: ReadonlySet<Evento> = new Set(["identidad-rechazada", "origen-rechazado"]);
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function sucesoValido(valor: unknown): valor is Suceso {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return false;
  const { fecha, evento, dispositivo, nombre, detalle, suprimidos, ...resto } = valor as Record<string, unknown>;
  return (
    Object.keys(resto).length === 0 && typeof fecha === "string" && FECHA_ISO.test(fecha) && EVENTOS.includes(evento as Evento) &&
    (dispositivo === undefined || (typeof dispositivo === "string" && FORMATO_ID.test(dispositivo))) &&
    (nombre === undefined || (typeof nombre === "string" && sanearNombre(nombre) === nombre)) &&
    (detalle === undefined || DETALLES.includes(detalle as Detalle)) &&
    (suprimidos === undefined || (Number.isSafeInteger(suprimidos) && (suprimidos as number) > 0))
  );
}

function leerSucesos(texto: string | null): Suceso[] {
  const sucesos: Suceso[] = [];
  for (const linea of (texto ?? "").split("\n")) {
    if (linea === "") continue;
    try {
      const suceso: unknown = JSON.parse(linea);
      if (sucesoValido(suceso)) sucesos.push(suceso);
    } catch {
      continue;
    }
  }
  return sucesos;
}

export class Registro {
  private cola: Promise<unknown> = Promise.resolve();
  private readonly rechazos = new Map<Evento, { ultimo: number; suprimidos: number }>();

  private constructor(
    private readonly ruta: string,
    private readonly opciones: Required<OpcionesDeRegistro>,
    private tamano: number,
    private recientes: Suceso[],
  ) {}

  static async abrir(carpeta: string, opciones: OpcionesDeRegistro): Promise<Registro> {
    await comprobarCarpeta(carpeta);
    const ruta = join(carpeta, ARCHIVO);
    const anterior = leerSucesos(await leerSinEnlaces(`${ruta}.1`));
    const texto = await leerSinEnlaces(ruta);
    const tamano = texto === null ? 0 : (await stat(ruta)).size;
    const recientes = [...anterior, ...leerSucesos(texto)].slice(-MAXIMO_VISIBLES);
    return new Registro(ruta, { limiteBytes: LIMITE_BYTES, ...opciones }, tamano, recientes);
  }

  ultimos(): Suceso[] {
    return this.recientes.map((suceso) => ({ ...suceso })).reverse();
  }

  anotar(evento: Evento, datos: DatosDeSuceso, ahora: number): Promise<void> {
    const suceso: Suceso = { fecha: new Date(ahora).toISOString(), evento };
    if (datos.dispositivo !== undefined && FORMATO_ID.test(datos.dispositivo)) suceso.dispositivo = datos.dispositivo;
    if (datos.nombre !== undefined) suceso.nombre = sanearNombre(datos.nombre);
    if (datos.detalle !== undefined) suceso.detalle = datos.detalle;
    if (RECHAZOS.has(evento)) {
      const anterior = this.rechazos.get(evento);
      if (anterior !== undefined && ahora - anterior.ultimo < PAUSA_DE_RECHAZOS_MS) {
        anterior.suprimidos += 1;
        return Promise.resolve();
      }
      if (anterior !== undefined && anterior.suprimidos > 0) suceso.suprimidos = anterior.suprimidos;
      this.rechazos.set(evento, { ultimo: ahora, suprimidos: 0 });
    }
    const linea = `${JSON.stringify(suceso)}\n`;
    const tarea = async (): Promise<void> => {
      try {
        await this.escribir(linea);
      } catch (error) {
        this.opciones.salida(`acceso: aviso: no se pudo escribir ${ARCHIVO} (${(error as NodeJS.ErrnoException).code ?? "desconocido"})\n`);
      }
      this.recientes = [...this.recientes, suceso].slice(-MAXIMO_VISIBLES);
      this.opciones.salida(`acceso: ${linea}`);
    };
    const resultado = this.cola.then(tarea, tarea);
    this.cola = resultado.catch(() => undefined);
    return resultado;
  }

  private async escribir(linea: string): Promise<void> {
    const bytes = Buffer.byteLength(linea, "utf8");
    if (this.tamano > 0 && this.tamano + bytes > this.opciones.limiteBytes) {
      await rename(this.ruta, `${this.ruta}.1`);
      this.tamano = 0;
    }
    const archivo = await open(this.ruta, ESCRIBIR_AL_FINAL, 0o600);
    try {
      await archivo.writeFile(linea, "utf8");
    } finally {
      await archivo.close();
    }
    this.tamano += bytes;
  }
}
