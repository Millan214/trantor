import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { autorizada } from "./autenticacion.js";

const RUTA_SALUD = "/salud";

function responder(respuesta: ServerResponse, codigo: number, cabeceras: Record<string, string> = {}): void {
  respuesta.writeHead(codigo, { ...cabeceras, "content-length": "0", connection: "close" });
  respuesta.end();
}

function traeCuerpo(peticion: IncomingMessage): boolean {
  const longitud = peticion.headers["content-length"];
  return peticion.headers["transfer-encoding"] !== undefined || (longitud !== undefined && longitud !== "0");
}

function atender(peticion: IncomingMessage, respuesta: ServerResponse, secreto: string): void {
  if (!autorizada(peticion.headers.authorization, secreto)) {
    responder(respuesta, 401, { "www-authenticate": "Bearer" });
    return;
  }
  if (traeCuerpo(peticion)) {
    responder(respuesta, 413);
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
  responder(respuesta, 204);
}

export function crearServidor(secreto: string): Server {
  return createServer(
    { requestTimeout: 10_000, headersTimeout: 5_000, maxHeaderSize: 8_192 },
    (peticion, respuesta) => atender(peticion, respuesta, secreto),
  );
}
