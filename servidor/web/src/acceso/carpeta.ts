import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";

export class ErrorDeCarpeta extends Error {}

export async function comprobarCarpeta(carpeta: string): Promise<void> {
  try {
    await mkdir(carpeta, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const estado = await lstat(carpeta);
  if (!estado.isDirectory()) throw new ErrorDeCarpeta("la carpeta de datos de la web no es una carpeta real");
  if ((estado.mode & 0o022) !== 0) throw new ErrorDeCarpeta("la carpeta de datos de la web la pueden escribir otros usuarios");
  const uid = process.getuid?.();
  if (uid !== undefined && estado.uid !== uid) throw new ErrorDeCarpeta("la carpeta de datos de la web es de otro usuario");
}

export async function leerSinEnlaces(ruta: string): Promise<string | null> {
  let archivo;
  try {
    archivo = await open(ruta, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    const codigo = (error as NodeJS.ErrnoException).code;
    if (codigo === "ENOENT") return null;
    if (codigo === "ELOOP") throw new ErrorDeCarpeta("un archivo de datos de la web es un enlace");
    throw error;
  }
  try {
    if (!(await archivo.stat()).isFile()) throw new ErrorDeCarpeta("un archivo de datos de la web no es un archivo normal");
    return await archivo.readFile("utf8");
  } finally {
    await archivo.close();
  }
}

export const ESCRIBIR_AL_FINAL = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW;
export const CREAR_NUEVO = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;
