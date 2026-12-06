import type { FastifyReply } from "fastify";

export const ERRORES = {
  "peticion-invalida": { estado: 400, mensaje: "La petición no es válida." },
  sesion: { estado: 401, mensaje: "Este dispositivo no está emparejado." },
  "sesion-caducada": { estado: 401, mensaje: "La sesión de este dispositivo ha caducado. Vuelve a emparejarlo." },
  identidad: { estado: 403, mensaje: "Esta web solo es para su dueño." },
  origen: { estado: 403, mensaje: "La petición no viene de esta web." },
  "codigo-incorrecto": { estado: 403, mensaje: "El código no coincide." },
  "no-encontrada": { estado: 404, mensaje: "No existe." },
  "dispositivo-desconocido": { estado: 404, mensaje: "Ese dispositivo no está emparejado." },
  "solicitud-desconocida": { estado: 404, mensaje: "Esa solicitud ya no existe." },
  "ya-emparejado": { estado: 409, mensaje: "Este dispositivo ya está emparejado." },
  "demasiados-dispositivos": { estado: 409, mensaje: "Hay demasiados dispositivos emparejados. Revoca alguno antes." },
  "demasiado-grande": { estado: 413, mensaje: "La petición es demasiado grande." },
  "tipo-de-contenido": { estado: 415, mensaje: "La petición debe ser JSON." },
  "demasiadas-peticiones": { estado: 429, mensaje: "Demasiados intentos. Espera un poco." },
  "demasiadas-conexiones": { estado: 429, mensaje: "Hay demasiadas conexiones abiertas desde este dispositivo." },
  "solicitudes-llenas": { estado: 429, mensaje: "Hay demasiadas solicitudes pendientes. Espera unos minutos." },
  interno: { estado: 500, mensaje: "Algo ha fallado en el servidor." },
  agente: { estado: 502, mensaje: "El asistente no responde bien ahora mismo." },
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
