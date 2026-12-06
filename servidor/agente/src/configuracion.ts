import type { KeyObject } from "node:crypto";
import { ErrorDeClave, leerClavePublica } from "./firma.js";

export class ErrorDeConfiguracion extends Error {}

export interface Configuracion {
  clavePublica: KeyObject;
  puerto: number;
  direccion: string;
}

const PUERTO = 8090;
const DIRECCION = "::";
const PROHIBIDAS: ReadonlyArray<[string, string]> = [
  ["SECRETO_AGENTE", "SECRETO_AGENTE ya no se usa desde F1.13; bórrala del servicio en Railway"],
  ["CLAVE_PRIVADA_WEB", "CLAVE_PRIVADA_WEB no puede estar en el servicio del agente; vive solo en el servicio web"],
];

export function leerConfiguracion(entorno: Record<string, string | undefined>): Configuracion {
  for (const [variable, mensaje] of PROHIBIDAS) {
    if ((entorno[variable] ?? "") !== "") throw new ErrorDeConfiguracion(mensaje);
  }
  const texto = entorno.CLAVE_PUBLICA_WEB ?? "";
  if (texto === "") {
    throw new ErrorDeConfiguracion(
      "falta CLAVE_PUBLICA_WEB; genera el par con generar-claves y pon aquí la clave pública que imprime",
    );
  }
  try {
    return { clavePublica: leerClavePublica(texto), puerto: PUERTO, direccion: DIRECCION };
  } catch (error) {
    if (error instanceof ErrorDeClave) {
      throw new ErrorDeConfiguracion(
        "CLAVE_PUBLICA_WEB no es una clave pública Ed25519: deben ser 43 caracteres base64url, en una sola línea y sin comillas",
      );
    }
    throw error;
  }
}
