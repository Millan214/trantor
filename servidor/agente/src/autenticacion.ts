import { createHash, timingSafeEqual } from "node:crypto";

const ESQUEMA = "Bearer ";

function resumir(valor: string): Buffer {
  return createHash("sha256").update(valor, "utf8").digest();
}

export function autorizada(cabecera: string | readonly string[] | undefined, secreto: string): boolean {
  if (typeof cabecera !== "string" || !cabecera.startsWith(ESQUEMA)) {
    return false;
  }
  return timingSafeEqual(resumir(cabecera.slice(ESQUEMA.length)), resumir(secreto));
}
