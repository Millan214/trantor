import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";

export interface OpcionesDelCupo {
  archivo: string;
  tope: number;
  topeCosteUsd: number | null;
}

interface Consumo {
  dia: string;
  turnos: number;
  costeUsd: number;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const FORMATO_DE_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });
const SOLO_LECTURA_SIN_ENLACES = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
const MAXIMO_BYTES = 4096;

export function diaDeMadrid(ahora: number): string {
  return FORMATO_DE_DIA.format(ahora);
}

function analizar(texto: string): Consumo | null {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  const { version, dia, turnos, costeUsd } = datos as Record<string, unknown>;
  if (Object.keys(datos).sort().join(",") !== "costeUsd,dia,turnos,version" || version !== 1) return null;
  if (typeof dia !== "string" || !DIA.test(dia)) return null;
  if (typeof turnos !== "number" || !Number.isSafeInteger(turnos) || turnos < 0) return null;
  if (typeof costeUsd !== "number" || !Number.isFinite(costeUsd) || costeUsd < 0) return null;
  return { dia, turnos, costeUsd };
}

export class CupoDeTurnos {
  private consumo: Consumo | null = null;

  constructor(private readonly opciones: OpcionesDelCupo) {}

  async reservar(ahora: number): Promise<number | null> {
    const hoy = await this.deHoy(ahora);
    const agotado = hoy.turnos >= this.opciones.tope;
    const sinPresupuesto = this.opciones.topeCosteUsd !== null && hoy.costeUsd >= this.opciones.topeCosteUsd;
    if (agotado || sinPresupuesto) return null;
    await this.guardar({ ...hoy, turnos: hoy.turnos + 1 });
    return hoy.turnos + 1;
  }

  async anotarCoste(costeUsd: number, ahora: number): Promise<void> {
    if (!Number.isFinite(costeUsd) || costeUsd <= 0) return;
    const hoy = await this.deHoy(ahora);
    await this.guardar({ ...hoy, costeUsd: hoy.costeUsd + costeUsd });
  }

  private async deHoy(ahora: number): Promise<Consumo> {
    const dia = diaDeMadrid(ahora);
    if (this.consumo === null) {
      const leido = await this.leer(dia);
      if (leido === null) await this.guardar({ dia, turnos: this.opciones.tope, costeUsd: 0 });
      else this.consumo = leido;
    }
    if (this.consumo === null) throw new Error("cupo sin estado");
    return this.consumo.dia === dia ? this.consumo : { dia, turnos: 0, costeUsd: 0 };
  }

  private async leer(dia: string): Promise<Consumo | null> {
    let archivo;
    try {
      archivo = await open(this.opciones.archivo, SOLO_LECTURA_SIN_ENLACES);
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT" ? { dia, turnos: 0, costeUsd: 0 } : null;
    }
    try {
      const estado = await archivo.stat();
      return estado.isFile() && estado.size <= MAXIMO_BYTES ? analizar(await archivo.readFile("utf8")) : null;
    } finally {
      await archivo.close();
    }
  }

  private async guardar(consumo: Consumo): Promise<void> {
    await mkdir(dirname(this.opciones.archivo), { recursive: true, mode: 0o700 });
    const temporal = `${this.opciones.archivo}.${randomBytes(6).toString("hex")}`;
    const archivo = await open(temporal, "wx", 0o600);
    try {
      await archivo.writeFile(JSON.stringify({ version: 1, ...consumo }), "utf8");
    } finally {
      await archivo.close();
    }
    try {
      await rename(temporal, this.opciones.archivo);
    } catch (error) {
      await rm(temporal, { force: true });
      throw error;
    }
    this.consumo = consumo;
  }
}
