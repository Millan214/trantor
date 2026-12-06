import { createHash, createPublicKey, randomBytes, sign, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";

export class ErrorDeClave extends Error {}

export const ESQUEMA = "Trantor-Ed25519";
export const CABECERA_FECHA = "x-trantor-fecha";
export const CABECERA_NONCE = "x-trantor-nonce";
export const CABECERA_FIRMA = "x-trantor-firma";
export const FORMATO_FECHA = /^\d{13}$/;
export const FORMATO_NONCE = /^[A-Za-z0-9_-]{22}$/;
export const FORMATO_FIRMA = /^[A-Za-z0-9_-]{86}$/;

const VERSION = "trantor-v1";
export const AUDIENCIA_AGENTE = "agente";
const ORDEN_PEQUENO: ReadonlySet<string> = new Set([
  "0100000000000000000000000000000000000000000000000000000000000000",
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "0000000000000000000000000000000000000000000000000000000000000080",
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa",
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85",
]);
const FORMATO_CLAVE = /^[A-Za-z0-9_-]{43}$/;

export interface PeticionFirmada {
  metodo: string;
  ruta: string;
  cuerpo: Buffer;
  fecha: number;
  nonce: string;
  firma: string;
}

export interface DatosParaFirmar {
  metodo: string;
  ruta: string;
  cuerpo?: string | Buffer;
  fecha?: number;
  nonce?: string;
  audiencia?: string;
}

function cadenaCanonica(audiencia: string, metodo: string, ruta: string, cuerpo: Buffer, fecha: number, nonce: string): Buffer {
  const resumen = createHash("sha256").update(cuerpo).digest("hex");
  return Buffer.from([VERSION, audiencia, metodo, ruta, String(fecha), nonce, resumen].join("\n"), "utf8");
}

function yFueraDelCuerpo(cruda: Buffer): boolean {
  const primero = cruda[0] ?? 0;
  const ultimo = (cruda[31] ?? 0) & 0x7f;
  return primero >= 0xed && ultimo === 0x7f && cruda.subarray(1, 31).every((octeto) => octeto === 0xff);
}

export function firmarPeticion(clavePrivada: KeyObject, datos: DatosParaFirmar): Record<string, string> {
  const fecha = datos.fecha ?? Date.now();
  const nonce = datos.nonce ?? randomBytes(16).toString("base64url");
  const cuerpo = typeof datos.cuerpo === "string" ? Buffer.from(datos.cuerpo, "utf8") : (datos.cuerpo ?? Buffer.alloc(0));
  const firma = sign(null, cadenaCanonica(datos.audiencia ?? AUDIENCIA_AGENTE, datos.metodo, datos.ruta, cuerpo, fecha, nonce), clavePrivada);
  return {
    [CABECERA_FECHA]: String(fecha),
    [CABECERA_NONCE]: nonce,
    [CABECERA_FIRMA]: firma.toString("base64url"),
  };
}

export function verificarFirma(clavePublica: KeyObject, peticion: PeticionFirmada, audiencia = AUDIENCIA_AGENTE): boolean {
  if (!FORMATO_FIRMA.test(peticion.firma) || /[\r\n]/.test(peticion.metodo + peticion.ruta)) return false;
  const cadena = cadenaCanonica(audiencia, peticion.metodo, peticion.ruta, peticion.cuerpo, peticion.fecha, peticion.nonce);
  try {
    return verify(null, cadena, clavePublica, Buffer.from(peticion.firma, "base64url"));
  } catch {
    return false;
  }
}

export function leerClavePublica(texto: string): KeyObject {
  if (!FORMATO_CLAVE.test(texto)) throw new ErrorDeClave("la clave pública no tiene 43 caracteres base64url");
  const cruda = Buffer.from(texto, "base64url");
  if (cruda.length !== 32 || cruda.toString("base64url") !== texto) {
    throw new ErrorDeClave("la clave pública no está en forma canónica");
  }
  if (cruda.every((octeto) => octeto === 0) || ORDEN_PEQUENO.has(cruda.toString("hex"))) {
    throw new ErrorDeClave("la clave pública es un punto débil de la curva");
  }
  if (yFueraDelCuerpo(cruda)) throw new ErrorDeClave("la clave pública no está en forma canónica");
  let clave: KeyObject;
  try {
    clave = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: texto }, format: "jwk" });
  } catch {
    throw new ErrorDeClave("la clave pública no es una clave Ed25519");
  }
  if (clave.asymmetricKeyType !== "ed25519") throw new ErrorDeClave("la clave pública no es una clave Ed25519");
  return clave;
}

export function clavePublicaEnTexto(clave: KeyObject): string {
  const { x } = clave.export({ format: "jwk" });
  if (typeof x !== "string") throw new ErrorDeClave("no es una clave pública Ed25519");
  return x;
}
