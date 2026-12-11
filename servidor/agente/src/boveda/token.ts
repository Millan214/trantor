import { constants } from "node:fs";
import { lstat, open, unlink } from "node:fs/promises";

export const RUTA_TOKEN = "/run/agente/token-lectura";

export type MotivoSinToken = "ausente" | "no-es-archivo" | "duenio" | "modo" | "tamanio" | "formato";

export interface LecturaDeToken {
  token: string | null;
  motivo: MotivoSinToken | null;
}

const MAXIMO_BYTES = 256;
const MODOS: ReadonlySet<number> = new Set([0o400, 0o600]);
const FORMATO = /^github_pat_[A-Za-z0-9_]+$/;
const SOLO_LECTURA_SIN_ENLACES = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

function sinToken(motivo: MotivoSinToken): LecturaDeToken {
  return { token: null, motivo };
}

async function leerContenido(ruta: string, uid: number): Promise<LecturaDeToken> {
  const estado = await lstat(ruta);
  if (!estado.isFile()) return sinToken("no-es-archivo");
  if (estado.uid !== uid) return sinToken("duenio");
  if (!MODOS.has(estado.mode & 0o777)) return sinToken("modo");
  if (estado.size > MAXIMO_BYTES) return sinToken("tamanio");
  const archivo = await open(ruta, SOLO_LECTURA_SIN_ENLACES);
  try {
    const abierto = await archivo.stat();
    if (abierto.ino !== estado.ino || abierto.dev !== estado.dev || !abierto.isFile()) return sinToken("no-es-archivo");
    const contenido = Buffer.alloc(MAXIMO_BYTES + 1);
    const { bytesRead } = await archivo.read(contenido, 0, contenido.length, 0);
    if (bytesRead > MAXIMO_BYTES) return sinToken("tamanio");
    const token = contenido.subarray(0, bytesRead).toString("utf8");
    return FORMATO.test(token) ? { token, motivo: null } : sinToken("formato");
  } finally {
    await archivo.close();
  }
}

export async function leerTokenDeLectura(ruta: string = RUTA_TOKEN, uid: number = process.getuid?.() ?? -1): Promise<LecturaDeToken> {
  try {
    await lstat(ruta);
  } catch {
    return sinToken("ausente");
  }
  try {
    return await leerContenido(ruta, uid);
  } catch {
    return sinToken("no-es-archivo");
  } finally {
    await unlink(ruta).catch(() => undefined);
  }
}
