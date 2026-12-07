import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Reglas = ReadonlyArray<readonly [RegExp, string]>;

const REGLAS_HTML: Reglas = [
  [/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i, "script en línea"],
  [/<style\b/i, "elemento style"],
  [/<[^>]+\sstyle\s*=/i, "atributo style"],
  [/<[^>]+\son[a-z]+\s*=/i, "manejador de eventos en línea"],
  [/javascript:/i, "URL javascript:"],
];

const REGLAS_JS: Reglas = [
  [/\beval\s*\(/, "eval"],
  [/\bnew\s+Function\s*\(/, "new Function"],
  [/[\w$)]\(\s*([`"'])style\1\s*,\s*\{/, "elemento style desde JS"],
];

function aplicar(reglas: Reglas, texto: string): string[] {
  return reglas.filter(([patron]) => patron.test(texto)).map(([, problema]) => problema);
}

export function problemasDeHtml(html: string): string[] {
  return aplicar(REGLAS_HTML, html);
}

export function problemasDeJs(codigo: string): string[] {
  return aplicar(REGLAS_JS, codigo);
}

function archivos(carpeta: string, extension: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true, recursive: true })
    .filter((entrada) => entrada.isFile() && entrada.name.endsWith(extension))
    .map((entrada) => join(entrada.parentPath, entrada.name));
}

if (process.argv[1]?.endsWith("comprobar-dist.ts")) {
  const carpeta = process.argv[2] ?? "dist";
  const html = archivos(carpeta, ".html");
  const js = archivos(carpeta, ".js");
  const fallos = [
    ...html.flatMap((archivo) => problemasDeHtml(readFileSync(archivo, "utf8")).map((problema) => `${archivo}: ${problema}`)),
    ...js.flatMap((archivo) => problemasDeJs(readFileSync(archivo, "utf8")).map((problema) => `${archivo}: ${problema}`)),
  ];
  if (html.length === 0) fallos.push(`${carpeta}: no hay ningún HTML`);
  for (const fallo of fallos) process.stderr.write(`comprobar-dist: ${fallo}\n`);
  if (fallos.length > 0) process.exit(1);
  process.stdout.write(`comprobar-dist: ${html.length} HTML sin scripts ni estilos en línea y ${js.length} JS sin eval, new Function ni elementos style\n`);
}
