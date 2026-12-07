import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REGLAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i, "script en línea"],
  [/<style\b/i, "elemento style"],
  [/<[^>]+\sstyle\s*=/i, "atributo style"],
  [/<[^>]+\son[a-z]+\s*=/i, "manejador de eventos en línea"],
  [/javascript:/i, "URL javascript:"],
];

export function problemasDeHtml(html: string): string[] {
  return REGLAS.filter(([patron]) => patron.test(html)).map(([, problema]) => problema);
}

function archivosHtml(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true, recursive: true })
    .filter((entrada) => entrada.isFile() && entrada.name.endsWith(".html"))
    .map((entrada) => join(entrada.parentPath, entrada.name));
}

if (process.argv[1]?.endsWith("comprobar-dist.ts")) {
  const carpeta = process.argv[2] ?? "dist";
  const archivos = archivosHtml(carpeta);
  const fallos = archivos.flatMap((archivo) => problemasDeHtml(readFileSync(archivo, "utf8")).map((problema) => `${archivo}: ${problema}`));
  if (archivos.length === 0) fallos.push(`${carpeta}: no hay ningún HTML`);
  for (const fallo of fallos) process.stderr.write(`comprobar-dist: ${fallo}\n`);
  if (fallos.length > 0) process.exit(1);
  process.stdout.write(`comprobar-dist: ${archivos.length} HTML sin scripts ni estilos en línea\n`);
}
