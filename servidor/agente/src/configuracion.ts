import type { KeyObject } from "node:crypto";
import { ErrorDeClave, leerClavePublica } from "./firma.js";

export class ErrorDeConfiguracion extends Error {}

export interface Configuracion {
  clavePublica: KeyObject;
  puerto: number;
  direccion: string;
  turnosDiarios: number;
  topeCosteUsd: number | null;
  urlBoveda: string;
  protocolos: string[];
}

const PUERTO = 8090;
const DIRECCION = "::";
const TURNOS_DIARIOS = 100;
const MAXIMO_TURNOS_DIARIOS = 500;
const TOPE_COSTE_USD = 2;
const ORIGEN = "https://github.com";
const REPOSITORIO_BOVEDA = "Millan214/boveda";
const PROHIBIDAS: ReadonlyArray<[string, string]> = [
  ["SECRETO_AGENTE", "SECRETO_AGENTE ya no se usa desde F1.13; bórrala del servicio en Railway"],
  ["CLAVE_PRIVADA_WEB", "CLAVE_PRIVADA_WEB no puede estar en el servicio del agente; vive solo en el servicio web"],
];

function turnosDiarios(texto: string): number {
  if (texto === "") return TURNOS_DIARIOS;
  if (!/^[1-9]\d{0,2}$/.test(texto) || Number(texto) > MAXIMO_TURNOS_DIARIOS) {
    throw new ErrorDeConfiguracion(`TURNOS_DIARIOS debe ser un número entero entre 1 y ${MAXIMO_TURNOS_DIARIOS}, o quedar vacía para usar ${TURNOS_DIARIOS}`);
  }
  return Number(texto);
}

function urlBoveda(entorno: Record<string, string | undefined>): string {
  const origen = (entorno.ORIGEN_REPOSITORIOS ?? "") === "" ? ORIGEN : (entorno.ORIGEN_REPOSITORIOS ?? ORIGEN);
  const repositorio = (entorno.REPOSITORIOS ?? "").split(/\s+/).find((nombre) => nombre.split("/").at(-1) === "boveda") ?? REPOSITORIO_BOVEDA;
  return `${origen}/${repositorio}.git`;
}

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
  let clavePublica: KeyObject;
  try {
    clavePublica = leerClavePublica(texto);
  } catch (error) {
    if (error instanceof ErrorDeClave) {
      throw new ErrorDeConfiguracion(
        "CLAVE_PUBLICA_WEB no es una clave pública Ed25519: deben ser 43 caracteres base64url, en una sola línea y sin comillas",
      );
    }
    throw error;
  }
  const url = urlBoveda(entorno);
  return {
    clavePublica,
    puerto: PUERTO,
    direccion: DIRECCION,
    turnosDiarios: turnosDiarios(entorno.TURNOS_DIARIOS ?? ""),
    topeCosteUsd: (entorno.ANTHROPIC_API_KEY ?? "") === "" ? null : TOPE_COSTE_USD,
    urlBoveda: url,
    protocolos: [url.slice(0, Math.max(0, url.indexOf("://")))],
  };
}
