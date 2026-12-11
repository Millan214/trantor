import { nombreDeProyectoValido } from "../proyectos.js";

export const RUTA_TURNO = "/turno";
export const MAXIMO_PETICION = 8 * 1024;
export const MAXIMO_RESPUESTA = 16 * 1024;
export const MAXIMO_TEXTO_PETICION = 2000;
export const MAXIMO_TEXTO_RESPUESTA = 4000;
export const MAXIMO_ARCHIVOS = 10;
export const MAXIMO_RUTA = 120;
export const ORIGENES = ["voz", "texto"] as const;
export const AVISOS = ["sin-sincronizar", "conflicto", "sin-guardar", "rechazado"] as const;
export const CODIGOS_DE_TURNO = {
  ocupado: 409,
  invalido: 422,
  tope: 429,
  fallo: 502,
  sinBoveda: 503,
  plazo: 504,
} as const;

export type Origen = (typeof ORIGENES)[number];
export type Aviso = (typeof AVISOS)[number];

export interface PeticionDeTurno {
  id: string;
  dispositivo: string;
  proyecto: string | null;
  texto: string;
  origen: Origen;
}

export interface RespuestaDeTurno {
  texto: string;
  archivos: string[];
  aviso: Aviso | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DISPOSITIVO = /^[A-Za-z0-9_-]{22}$/;
const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u;
const HAY_INVISIBLES = /[​-‏‪-‮⁠-⁩﻿\ud800-\udfff]/u;
const RARO_EN_RUTA = /[^\p{L}\p{N} ._/-]/gu;
const RUTA_LEGIBLE = /^[\p{L}\p{N} ._/?-]+$/u;
const CLAVES_PETICION = "dispositivo,id,origen,proyecto,texto";
const CLAVES_RESPUESTA = "archivos,aviso,texto";

function objetoJson(cuerpo: Buffer | string, maximo: number): Record<string, unknown> | null {
  const bytes = typeof cuerpo === "string" ? Buffer.from(cuerpo, "utf8") : cuerpo;
  if (bytes.length > maximo) return null;
  let datos: unknown;
  try {
    datos = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  return datos as Record<string, unknown>;
}

function clavesExactas(datos: Record<string, unknown>, esperadas: string): boolean {
  return Object.keys(datos).sort().join(",") === esperadas;
}

function textoValido(texto: unknown, maximo: number): texto is string {
  if (typeof texto !== "string" || CONTROL_SALVO_SALTO.test(texto) || HAY_INVISIBLES.test(texto)) return false;
  if (texto.normalize("NFC") !== texto) return false;
  const largo = Array.from(texto).length;
  return largo > 0 && largo <= maximo;
}

function proyectoValido(proyecto: unknown): proyecto is string | null {
  if (proyecto === null) return true;
  return typeof proyecto === "string" && proyecto.normalize("NFC") === proyecto && nombreDeProyectoValido(proyecto);
}

function esOrigen(origen: unknown): origen is Origen {
  return ORIGENES.some((valido) => valido === origen);
}

function esAviso(aviso: unknown): aviso is Aviso {
  return AVISOS.some((valido) => valido === aviso);
}

export function rutaLegible(ruta: string): string {
  return Array.from(ruta.replace(RARO_EN_RUTA, "?")).slice(0, MAXIMO_RUTA).join("");
}

function rutaValida(ruta: unknown): ruta is string {
  return typeof ruta === "string" && RUTA_LEGIBLE.test(ruta) && Array.from(ruta).length <= MAXIMO_RUTA;
}

export function analizarPeticionDeTurno(cuerpo: Buffer | string): PeticionDeTurno | null {
  const datos = objetoJson(cuerpo, MAXIMO_PETICION);
  if (datos === null || !clavesExactas(datos, CLAVES_PETICION)) return null;
  const { id, dispositivo, proyecto, texto, origen } = datos;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof dispositivo !== "string" || !DISPOSITIVO.test(dispositivo)) return null;
  if (!proyectoValido(proyecto) || !textoValido(texto, MAXIMO_TEXTO_PETICION) || !esOrigen(origen)) return null;
  return { id, dispositivo, proyecto, texto, origen };
}

export function analizarRespuestaDeTurno(cuerpo: Buffer | string): RespuestaDeTurno | null {
  const datos = objetoJson(cuerpo, MAXIMO_RESPUESTA);
  if (datos === null || !clavesExactas(datos, CLAVES_RESPUESTA)) return null;
  const { texto, archivos, aviso } = datos;
  if (!textoValido(texto, MAXIMO_TEXTO_RESPUESTA)) return null;
  if (!Array.isArray(archivos) || archivos.length > MAXIMO_ARCHIVOS || !archivos.every(rutaValida)) return null;
  if (aviso !== null && !esAviso(aviso)) return null;
  return { texto, archivos: [...archivos], aviso };
}

function bytesDe(respuesta: RespuestaDeTurno): number {
  return Buffer.byteLength(JSON.stringify(respuesta), "utf8");
}

export function armarRespuestaDeTurno(texto: string, archivos: string[], aviso: Aviso | null): RespuestaDeTurno {
  const legibles = archivos
    .slice(0, MAXIMO_ARCHIVOS)
    .map(rutaLegible)
    .filter((ruta) => ruta !== "");
  const letras = Array.from(texto).slice(0, MAXIMO_TEXTO_RESPUESTA);
  let respuesta: RespuestaDeTurno = { texto: letras.join(""), archivos: legibles, aviso };
  let sobra = bytesDe(respuesta) - MAXIMO_RESPUESTA;
  while (sobra > 0 && letras.length > 1) {
    letras.length = Math.max(1, letras.length - Math.ceil(sobra / 6));
    respuesta = { texto: letras.join(""), archivos: legibles, aviso };
    sobra = bytesDe(respuesta) - MAXIMO_RESPUESTA;
  }
  return respuesta;
}
