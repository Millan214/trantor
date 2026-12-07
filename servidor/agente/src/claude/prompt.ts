import { randomBytes } from "node:crypto";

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

export function armarPrompt(datos: DatosDelPrompt): string {
  const nonce = datos.nonce ?? randomBytes(16).toString("hex");
  return [
    `Fecha y hora en Madrid: ${FECHA.format(datos.ahora)}, ${HORA.format(datos.ahora)}`,
    `Proyecto activo: ${datos.proyecto ?? "ninguno"}`,
    "",
    `<peticion-${nonce} origen="${datos.origen}">`,
    neutralizar(datos.texto),
    `</peticion-${nonce}>`,
  ].join("\n");
}
