import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";

export const RAIZ_BOVEDA = "/datos/repos/boveda";
export const CARPETA_PROYECTOS = "01 Projects";
export const MAXIMO_LEIDAS = 2000;
export const MAXIMO_PROYECTOS = 200;
export const MAXIMO_BYTES = 16 * 1024;

export interface ListaDeProyectos {
  proyectos: string[];
  truncada: boolean;
}

const NOMBRE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u;
const AUSENTE: ReadonlySet<string | undefined> = new Set(["ENOENT", "ENOTDIR"]);
const ORDEN = new Intl.Collator("es");

export function nombreDeProyectoValido(nombre: string): boolean {
  return NOMBRE.test(nombre) && !nombre.includes("..") && !/[ .]$/.test(nombre);
}

function listable(nombre: string): boolean {
  return !nombre.startsWith(".") && nombreDeProyectoValido(nombre) && nombre.normalize("NFC") === nombre;
}

async function esCarpetaReal(ruta: string): Promise<boolean> {
  try {
    return (await lstat(ruta)).isDirectory();
  } catch (error) {
    if (AUSENTE.has((error as NodeJS.ErrnoException).code)) return false;
    throw error;
  }
}

function bytesDe(proyectos: string[]): number {
  return Buffer.byteLength(JSON.stringify({ proyectos, truncada: false }), "utf8");
}

export async function listarProyectos(raiz: string): Promise<ListaDeProyectos | null> {
  const carpeta = join(raiz, CARPETA_PROYECTOS);
  if (!(await esCarpetaReal(raiz)) || !(await esCarpetaReal(carpeta))) return null;
  const candidatos: string[] = [];
  let leidas = 0;
  let truncada = false;
  for await (const entrada of await opendir(carpeta)) {
    if (leidas === MAXIMO_LEIDAS) {
      truncada = true;
      break;
    }
    leidas += 1;
    if (listable(entrada.name) && (await esCarpetaReal(join(carpeta, entrada.name)))) candidatos.push(entrada.name);
  }
  candidatos.sort(ORDEN.compare);
  const proyectos: string[] = [];
  for (const nombre of candidatos) {
    if (proyectos.length === MAXIMO_PROYECTOS || bytesDe([...proyectos, nombre]) > MAXIMO_BYTES) {
      truncada = true;
      break;
    }
    proyectos.push(nombre);
  }
  return { proyectos, truncada };
}
