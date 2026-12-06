const INVISIBLES = /[­؜​-‏‪-‮⁠-⁩﻿]/g;
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
const ENCABEZADO = /^\s*#{1,6}(\s+|$)/;
const SEPARADOR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;

export function sanearTexto(texto: string): string {
  return texto
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLES, "")
    .replace(/\t/g, " ")
    .replace(CONTROL, "")
    .split("\n")
    .filter((linea) => !SEPARADOR.test(linea))
    .map((linea) => linea.replace(ENCABEZADO, "").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
