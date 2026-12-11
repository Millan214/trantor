import { randomBytes } from "node:crypto";
import { nombreDeProyectoValido } from "../proyectos.js";

export interface DatosDelPrompt {
  ahora: Date;
  proyecto: string | null;
  texto: string;
  origen: "voz" | "texto";
  nonce?: string;
}

const ZONA = "Europe/Madrid";
const FECHA = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const HORA = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function neutralizar(texto: string): string {
  return texto.replace(/<(\s*\/?\s*)peticion/gi, "‹$1peticion");
}

export class ErrorDePrompt extends Error {}

export function armarPrompt(datos: DatosDelPrompt): string {
  if (datos.proyecto !== null && !nombreDeProyectoValido(datos.proyecto)) throw new ErrorDePrompt("proyecto no válido");
  const nonce = datos.nonce ?? randomBytes(16).toString("hex");
  const proyecto = datos.proyecto === null ? "" : ` proyecto="${datos.proyecto}"`;
  return [
    `Fecha y hora en Madrid: ${FECHA.format(datos.ahora)}, ${HORA.format(datos.ahora)}`,
    "",
    `<peticion-${nonce} origen="${datos.origen}"${proyecto}>`,
    neutralizar(datos.texto),
    `</peticion-${nonce}>`,
  ].join("\n");
}
