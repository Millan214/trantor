import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { CREAR_NUEVO, comprobarCarpeta, leerSinEnlaces } from "../acceso/carpeta.js";

export type Reserva = "ok" | "tope-diario" | "cupo-ilegible";

interface Consumo {
  dia: string | null;
  segundos: number;
  ilegible: boolean;
}

const ARCHIVO = "consumo-stt.json";
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const FORMATO_DE_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

export function diaDeMadrid(ahora: number): string {
  return FORMATO_DE_DIA.format(ahora);
}

function analizar(texto: string | null): Consumo | null {
  if (texto === null) return { dia: null, segundos: 0, ilegible: false };
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  const { version, dia, segundos, ilegible } = datos as Record<string, unknown>;
  const claves = Object.keys(datos).sort().join(",");
  const conMarca = claves === "dia,ilegible,segundos,version" && ilegible === true;
  if ((claves !== "dia,segundos,version" && !conMarca) || version !== 1) return null;
  if (typeof dia !== "string" || !DIA.test(dia)) return null;
  if (typeof segundos !== "number" || !Number.isSafeInteger(segundos) || segundos < 0) return null;
  return { dia, segundos, ilegible: conMarca };
}

export class CupoDeTranscripcion {
  private cola: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly carpeta: string,
    private readonly tope: number,
    private consumo: Consumo,
    private agotadoSinDia: boolean,
  ) {}

  static async abrir(carpeta: string, minutosDiarios: number): Promise<CupoDeTranscripcion> {
    await comprobarCarpeta(carpeta);
    const consumo = analizar(await leerSinEnlaces(join(carpeta, ARCHIVO)));
    const tope = minutosDiarios * 60;
    return new CupoDeTranscripcion(carpeta, tope, consumo ?? { dia: null, segundos: tope, ilegible: true }, consumo === null);
  }

  hoy(ahora: number): number {
    if (this.agotadoSinDia) return this.tope;
    return this.consumo.dia === diaDeMadrid(ahora) ? this.consumo.segundos : 0;
  }

  reservar(segundos: number, ahora: number): Promise<Reserva> {
    const tarea = async (): Promise<Reserva> => {
      const dia = diaDeMadrid(ahora);
      if (this.agotadoSinDia) {
        const agotado = { dia, segundos: this.tope, ilegible: true };
        await this.escribir(agotado);
        this.agotadoSinDia = false;
        this.consumo = agotado;
      }
      const usados = this.hoy(ahora);
      const ilegibleHoy = this.consumo.ilegible && this.consumo.dia === dia;
      if (usados + segundos > this.tope) return ilegibleHoy ? "cupo-ilegible" : "tope-diario";
      const nuevo = { dia, segundos: usados + segundos, ilegible: false };
      await this.escribir(nuevo);
      this.consumo = nuevo;
      return "ok";
    };
    const resultado = this.cola.then(tarea, tarea);
    this.cola = resultado.catch(() => undefined);
    return resultado;
  }

  private async escribir(consumo: Consumo): Promise<void> {
    const destino = join(this.carpeta, ARCHIVO);
    const temporal = join(this.carpeta, `.${ARCHIVO}.${randomBytes(6).toString("hex")}.tmp`);
    const archivo = await open(temporal, CREAR_NUEVO, 0o600);
    try {
      try {
        const marca = consumo.ilegible ? { ilegible: true } : {};
        await archivo.writeFile(JSON.stringify({ version: 1, dia: consumo.dia, segundos: consumo.segundos, ...marca }), "utf8");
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
