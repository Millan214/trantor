export const MAXIMO_NOMBRE = 40;
const NOMBRE_POR_DEFECTO = "dispositivo";

export function sanearNombre(texto: string): string {
  const limpio = texto
    .normalize("NFC")
    .replace(/\p{Cc}/gu, " ")
    .replace(/[\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, "")
    .replace(/[^\p{L}\p{M}\p{N} ._-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const recortado = Array.from(limpio).slice(0, MAXIMO_NOMBRE).join("").trim();
  return recortado === "" ? NOMBRE_POR_DEFECTO : recortado;
}
