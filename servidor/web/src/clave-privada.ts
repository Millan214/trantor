import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { clavePublicaEnTexto } from "../../agente/src/firma.js";

export class ErrorDeClavePrivada extends Error {}

export interface Salidas {
  esTerminal: boolean;
  escribir: (texto: string) => void;
  avisar: (texto: string) => void;
}

const FORMATO = /^[A-Za-z0-9_-]{64}$/;
const USO = "uso: clave-en-linea <archivo PEM de la clave privada>\n     clave-en-linea --generar [--publica <archivo nuevo para la clave pública>]\n";
const TERMINAL =
  "error: no escribo la clave privada en una terminal; mándala por una tubería, por ejemplo a «railway variable set CLAVE_PRIVADA_WEB --stdin»\n";

function esEd25519(clave: KeyObject): boolean {
  return clave.asymmetricKeyType === "ed25519";
}

export function clavePrivadaEnLinea(clave: KeyObject): string {
  return clave.export({ format: "der", type: "pkcs8" }).toString("base64url");
}

export function clavePublicaDe(clavePrivada: KeyObject): string {
  return clavePublicaEnTexto(createPublicKey(clavePrivada));
}

export function leerClavePrivada(texto: string): KeyObject {
  if (!FORMATO.test(texto)) throw new ErrorDeClavePrivada("no son 64 caracteres base64url en una sola línea");
  const der = Buffer.from(texto, "base64url");
  if (der.toString("base64url") !== texto) throw new ErrorDeClavePrivada("no está en forma canónica");
  let clave: KeyObject;
  try {
    clave = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  } catch {
    throw new ErrorDeClavePrivada("no es una clave privada PKCS8");
  }
  if (!esEd25519(clave)) throw new ErrorDeClavePrivada("no es una clave Ed25519");
  if (clavePrivadaEnLinea(clave) !== texto) throw new ErrorDeClavePrivada("no está en forma canónica");
  return clave;
}

async function generar(argumentos: string[], salidas: Salidas): Promise<number> {
  const conArchivo = argumentos.length === 2 && argumentos[0] === "--publica" && (argumentos[1] ?? "") !== "";
  if (argumentos.length !== 0 && !conArchivo) {
    salidas.avisar(USO);
    return 64;
  }
  if (salidas.esTerminal) {
    salidas.avisar(TERMINAL);
    return 64;
  }
  const { privateKey } = generateKeyPairSync("ed25519");
  const publica = clavePublicaDe(privateKey);
  const rutaPublica = argumentos[1];
  if (conArchivo && rutaPublica !== undefined) {
    try {
      await writeFile(rutaPublica, `${publica}\n`, { flag: "wx", mode: 0o644 });
    } catch (error) {
      salidas.avisar(`error: no puedo crear el archivo de la clave pública (${(error as NodeJS.ErrnoException).code ?? "desconocido"}); no escribo la privada\n`);
      return 73;
    }
  }
  salidas.escribir(`${clavePrivadaEnLinea(privateKey)}\n`);
  salidas.avisar(`clave pública, para CLAVE_PUBLICA_WEB del agente: ${publica}\n`);
  return 0;
}

async function convertir(ruta: string, salidas: Salidas): Promise<number> {
  if (salidas.esTerminal) {
    salidas.avisar(TERMINAL);
    return 64;
  }
  let clave: KeyObject;
  try {
    clave = createPrivateKey(await readFile(ruta, "utf8"));
  } catch {
    salidas.avisar("error: el archivo no se puede leer o no es una clave privada en PEM\n");
    return 65;
  }
  if (!esEd25519(clave)) {
    salidas.avisar("error: la clave del archivo no es Ed25519\n");
    return 65;
  }
  salidas.escribir(`${clavePrivadaEnLinea(clave)}\n`);
  salidas.avisar(`clave pública, para CLAVE_PUBLICA_WEB del agente: ${clavePublicaDe(clave)}\n`);
  return 0;
}

export async function ejecutarClaveEnLinea(argumentos: string[], salidas: Salidas): Promise<number> {
  const [primero, ...resto] = argumentos;
  if (primero === "--generar") return generar(resto, salidas);
  if (primero !== undefined && resto.length === 0 && !primero.startsWith("-")) return convertir(primero, salidas);
  salidas.avisar(USO);
  return 64;
}
