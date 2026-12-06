import { createServer } from "node:http";
import type { KeyObject } from "node:crypto";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import {
  CABECERA_FECHA,
  CABECERA_FIRMA,
  CABECERA_NONCE,
  ESQUEMA,
  FORMATO_FECHA,
  FORMATO_FIRMA,
  FORMATO_NONCE,
  verificarFirma,
} from "./firma.js";
import { CacheDeNonces } from "./nonces.js";

export interface OpcionesDelServidor {
  clavePublica: KeyObject;
  ahora?: () => number;
  limiteCuerpo?: number;
  topeNonces?: number;
}

const RUTA_SALUD = "/salud";
const VENTANA_MS = 30_000;
const LIMITE_CUERPO = 64 * 1024;
const TOPE_NONCES = 10_000;

interface Estado {
  clavePublica: KeyObject;
  arranque: number;
  ahora: () => number;
  limiteCuerpo: number;
  nonces: CacheDeNonces;
}

function responder(respuesta: ServerResponse, codigo: number, cabeceras: Record<string, string> = {}): void {
  respuesta.writeHead(codigo, { ...cabeceras, "content-length": "0", connection: "close" });
  respuesta.end();
}

function noAutorizada(respuesta: ServerResponse): void {
  responder(respuesta, 401, { "www-authenticate": ESQUEMA });
}

function cabeceraUnica(peticion: IncomingMessage, nombre: string, formato: RegExp): string | undefined {
  const valor = peticion.headers[nombre];
  return typeof valor === "string" && formato.test(valor) ? valor : undefined;
}

function demasiadoLargo(peticion: IncomingMessage, limite: number): boolean {
  const longitud = peticion.headers["content-length"];
  return longitud !== undefined && !(/^\d+$/.test(longitud) && Number(longitud) <= limite);
}

function leerCuerpo(peticion: IncomingMessage, limite: number): Promise<Buffer | null> {
  return new Promise((resolver, rechazar) => {
    const trozos: Buffer[] = [];
    let total = 0;
    let terminado = false;
    peticion.on("data", (trozo: Buffer) => {
      if (terminado) return;
      total += trozo.length;
      if (total > limite) {
        terminado = true;
        resolver(null);
        return;
      }
      trozos.push(trozo);
    });
    peticion.on("end", () => {
      if (terminado) return;
      terminado = true;
      resolver(Buffer.concat(trozos));
    });
    peticion.on("error", rechazar);
  });
}

async function atender(peticion: IncomingMessage, respuesta: ServerResponse, estado: Estado): Promise<void> {
  const momento = estado.ahora();
  const fecha = cabeceraUnica(peticion, CABECERA_FECHA, FORMATO_FECHA);
  const nonce = cabeceraUnica(peticion, CABECERA_NONCE, FORMATO_NONCE);
  const firma = cabeceraUnica(peticion, CABECERA_FIRMA, FORMATO_FIRMA);
  if (fecha === undefined || nonce === undefined || firma === undefined || Math.abs(momento - Number(fecha)) > VENTANA_MS || Number(fecha) < estado.arranque) {
    noAutorizada(respuesta);
    return;
  }
  if (demasiadoLargo(peticion, estado.limiteCuerpo)) {
    responder(respuesta, 413);
    return;
  }
  const cuerpo = await leerCuerpo(peticion, estado.limiteCuerpo);
  if (cuerpo === null) {
    responder(respuesta, 413);
    return;
  }
  const firmada = { metodo: peticion.method ?? "", ruta: peticion.url ?? "", cuerpo, fecha: Number(fecha), nonce, firma };
  if (!verificarFirma(estado.clavePublica, firmada)) {
    noAutorizada(respuesta);
    return;
  }
  const registro = estado.nonces.registrar(nonce, Number(fecha), momento);
  if (registro === "repetido") {
    noAutorizada(respuesta);
    return;
  }
  if (registro === "lleno") {
    responder(respuesta, 503, { "retry-after": "30" });
    return;
  }
  if (peticion.url !== RUTA_SALUD) {
    responder(respuesta, 404);
    return;
  }
  if (peticion.method !== "GET") {
    responder(respuesta, 405, { allow: "GET" });
    return;
  }
  if (cuerpo.length > 0) {
    responder(respuesta, 413);
    return;
  }
  responder(respuesta, 204);
}

export function crearServidor(opciones: OpcionesDelServidor): Server {
  const ahora = opciones.ahora ?? Date.now;
  const estado: Estado = {
    clavePublica: opciones.clavePublica,
    arranque: ahora(),
    ahora,
    limiteCuerpo: opciones.limiteCuerpo ?? LIMITE_CUERPO,
    nonces: new CacheDeNonces(opciones.topeNonces ?? TOPE_NONCES, VENTANA_MS),
  };
  return createServer({ requestTimeout: 10_000, headersTimeout: 5_000, maxHeaderSize: 8_192 }, (peticion, respuesta) => {
    atender(peticion, respuesta, estado).catch(() => {
      if (!respuesta.headersSent) responder(respuesta, 500);
      else respuesta.destroy();
    });
  });
}
