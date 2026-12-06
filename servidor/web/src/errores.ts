import type { FastifyReply } from "fastify";

export const ERRORES = {
  "peticion-invalida": { estado: 400, mensaje: "La petición no es válida." },
  "no-encontrada": { estado: 404, mensaje: "No existe." },
  "demasiado-grande": { estado: 413, mensaje: "La petición es demasiado grande." },
  "tipo-de-contenido": { estado: 415, mensaje: "La petición debe ser JSON." },
  "demasiadas-peticiones": { estado: 429, mensaje: "Demasiados intentos. Espera un poco." },
  interno: { estado: 500, mensaje: "Algo ha fallado en el servidor." },
} as const;

export type CodigoDeError = keyof typeof ERRORES;

export function cuerpoDeError(codigo: CodigoDeError): { error: CodigoDeError; mensaje: string } {
  return { error: codigo, mensaje: ERRORES[codigo].mensaje };
}

export function responderError(respuesta: FastifyReply, codigo: CodigoDeError): FastifyReply {
  return respuesta.code(ERRORES[codigo].estado).send(cuerpoDeError(codigo));
}

export function codigoParaEstado(estado: number): CodigoDeError {
  if (estado === 404) return "no-encontrada";
  if (estado === 413) return "demasiado-grande";
  if (estado === 415) return "tipo-de-contenido";
  if (estado === 429) return "demasiadas-peticiones";
  if (estado >= 400 && estado < 500) return "peticion-invalida";
  return "interno";
}
