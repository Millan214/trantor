import { quitarInvisibles } from "../protocolo.js";

export const MAXIMO_HABLADO = 600;

const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;
const ENLACE = /!?\[([^\]]*)\]\([^)]*\)/gu;
const TITULO = /^[ \t]*#{1,6}[ \t]+/gmu;
const CITA = /^[ \t]*(?:>[ \t]?)+/gmu;
const VINETA = /^[ \t]*[-*+][ \t]+/gmu;
const MARCAS = /[*_`~]+/gu;
const ESPACIOS = /\s+/gu;
const FIN_DE_FRASE = /[.!?…]/u;

export function largoParaVoz(texto: string): number {
  return Math.max(Array.from(texto).length, texto.length);
}

function prefijo(texto: string, maximo: number): string {
  let resultado = "";
  for (const caracter of texto) {
    if (largoParaVoz(resultado + caracter) > maximo) break;
    resultado += caracter;
  }
  return resultado;
}

function cortar(texto: string, maximo: number): string {
  if (largoParaVoz(texto) <= maximo) return texto;
  const corte = prefijo(texto, maximo);
  const siguiente = texto.slice(corte.length, corte.length + 1);
  for (let indice = corte.length - 1; indice > 0; indice -= 1) {
    if (FIN_DE_FRASE.test(corte[indice] ?? "")) return corte.slice(0, indice + 1);
  }
  if (siguiente === " ") return corte;
  const espacio = corte.lastIndexOf(" ");
  return espacio > 0 ? corte.slice(0, espacio) : corte;
}

export function prepararTextoParaVoz(texto: string, maximo = MAXIMO_HABLADO): string {
  const limpio = quitarInvisibles(texto.replace(/\r\n?/gu, "\n").replace(CONTROL_SALVO_SALTO, " "))
    .replace(ENLACE, "$1")
    .replace(TITULO, "")
    .replace(CITA, "")
    .replace(VINETA, "")
    .replace(MARCAS, "")
    .replace(ESPACIOS, " ")
    .trim();
  return cortar(limpio, maximo).trim();
}
