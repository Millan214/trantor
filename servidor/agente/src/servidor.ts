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
import { listarProyectos } from "./proyectos.js";
import { MAXIMO_PETICION, RUTA_TURNO, analizarPeticionDeTurno } from "./turno/protocolo.js";
import type { PeticionDeTurno } from "./turno/protocolo.js";
import type { SalidaDelTurno } from "./turno/orquestador.js";

export type AtenderTurno = (peticion: PeticionDeTurno, senal: AbortSignal) => Promise<SalidaDelTurno>;

export interface OpcionesDelServidor {
  clavePublica: KeyObject;
  raizBoveda: string;
  ahora?: () => number;
  limiteCuerpo?: number;
  topeNonces?: number;
  turno?: AtenderTurno;
}

const VENTANA_MS = 30_000;
const LIMITE_CUERPO = 64 * 1024;
const TOPE_NONCES = 10_000;

interface Estado {
  clavePublica: KeyObject;
  raizBoveda: string;
  arranque: number;
  ahora: () => number;
  limiteCuerpo: number;
  nonces: CacheDeNonces;
  turno: AtenderTurno | undefined;
}

function responder(respuesta: ServerResponse, codigo: number, cabeceras: Record<string, string> = {}): void {
  respuesta.writeHead(codigo, { ...cabeceras, "content-length": "0", connection: "close" });
  respuesta.end();
}

interface Salida {
  codigo: number;
  json?: unknown;
}

interface Contexto {
  cuerpo: Buffer;
  senal: AbortSignal;
}

interface Ruta {
  metodo: string;
  conCuerpo?: boolean;
  atender: (estado: Estado, contexto: Contexto) => Promise<Salida>;
}

async function atenderTurno(estado: Estado, contexto: Contexto): Promise<Salida> {
  if (contexto.cuerpo.length > MAXIMO_PETICION) return { codigo: 413 };
  const peticion = analizarPeticionDeTurno(contexto.cuerpo);
  if (peticion === null) return { codigo: 422 };
  if (estado.turno === undefined) return { codigo: 503 };
  const salida = await estado.turno(peticion, contexto.senal);
  return salida.respuesta === undefined ? { codigo: salida.codigo } : { codigo: salida.codigo, json: salida.respuesta };
}

const RUTAS: ReadonlyMap<string, Ruta> = new Map([
  ["/salud", { metodo: "GET", atender: async () => ({ codigo: 204 }) }],
  [
    "/proyectos",
    {
      metodo: "GET",
      atender: async (estado: Estado) => {
        const lista = await listarProyectos(estado.raizBoveda);
        return lista === null ? { codigo: 503 } : { codigo: 200, json: lista };
      },
    },
  ],
  [RUTA_TURNO, { metodo: "POST", conCuerpo: true, atender: atenderTurno }],
]);

function responderJson(respuesta: ServerResponse, codigo: number, datos: unknown): void {
  const cuerpo = Buffer.from(JSON.stringify(datos), "utf8");
  respuesta.writeHead(codigo, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": String(cuerpo.length),
    connection: "close",
  });
  respuesta.end(cuerpo);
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
  const ruta = RUTAS.get(peticion.url ?? "");
  if (ruta === undefined) {
    responder(respuesta, 404);
    return;
  }
  if (peticion.method !== ruta.metodo) {
    responder(respuesta, 405, { allow: ruta.metodo });
    return;
  }
  if (ruta.conCuerpo !== true && cuerpo.length > 0) {
    responder(respuesta, 413);
    return;
  }
  const controlador = new AbortController();
  respuesta.on("close", () => {
    if (!respuesta.writableFinished) controlador.abort();
  });
  const salida = await ruta.atender(estado, { cuerpo, senal: controlador.signal });
  if (controlador.signal.aborted || respuesta.destroyed) return;
  if (salida.json === undefined) responder(respuesta, salida.codigo);
  else responderJson(respuesta, salida.codigo, salida.json);
}

export function crearServidor(opciones: OpcionesDelServidor): Server {
  const ahora = opciones.ahora ?? Date.now;
  const estado: Estado = {
    clavePublica: opciones.clavePublica,
    raizBoveda: opciones.raizBoveda,
    arranque: ahora(),
    ahora,
    limiteCuerpo: opciones.limiteCuerpo ?? LIMITE_CUERPO,
    nonces: new CacheDeNonces(opciones.topeNonces ?? TOPE_NONCES, VENTANA_MS),
    turno: opciones.turno,
  };
  return createServer({ requestTimeout: 10_000, headersTimeout: 5_000, maxHeaderSize: 8_192 }, (peticion, respuesta) => {
    atender(peticion, respuesta, estado).catch(() => {
      if (!respuesta.headersSent) responder(respuesta, 500);
      else respuesta.destroy();
    });
  });
}
