export const FORMATOS = ["audio/webm;codecs=opus", "audio/mp4"] as const;
export const ESTADOS = ["recibiendo", "pensando"] as const;
export const CODIGOS_DE_ERROR = [
  "mensaje-invalido",
  "turno-abierto",
  "sin-turno",
  "proyecto-desconocido",
  "demasiado-grande",
  "demasiado-largo",
  "silencio",
  "demasiados-turnos",
  "sin-respuesta",
  "interno",
] as const;

export type Formato = (typeof FORMATOS)[number];
export type Estado = (typeof ESTADOS)[number];
export type CodigoDeErrorDeTurno = (typeof CODIGOS_DE_ERROR)[number];

export const MENSAJES_DE_ERROR: Readonly<Record<CodigoDeErrorDeTurno, string>> = {
  "mensaje-invalido": "No he entendido el mensaje.",
  "turno-abierto": "Ya hay un turno en marcha.",
  "sin-turno": "No hay ningún turno abierto.",
  "proyecto-desconocido": "Ese proyecto ya no existe. Elige otro.",
  "demasiado-grande": "La grabación es demasiado grande.",
  "demasiado-largo": "La grabación ha durado demasiado.",
  silencio: "No ha llegado audio en un rato y he cerrado el turno.",
  "demasiados-turnos": "Demasiados turnos seguidos. Espera un minuto.",
  "sin-respuesta": "El asistente ha tardado demasiado en responder.",
  interno: "Algo ha fallado al procesar el turno.",
};

export const LIMITES = {
  trama: 64 * 1024,
  bytesPorTurno: 2 * 1024 * 1024,
  duracionMs: 120_000,
  silencioMs: 10_000,
  turnosPorMinuto: 10,
  socketsPorDispositivo: 3,
  pingMs: 30_000,
} as const;

export const CIERRES = { revocado: 4001, caducado: 4002 } as const;

export const MAXIMO_PROYECTO = 60;
const MAXIMO_MENSAJE = 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type MensajeCliente =
  | { tipo: "inicio"; id: string; proyecto: string | null; formato: Formato }
  | { tipo: "fin"; id: string }
  | { tipo: "cancelar"; id: string };

export type MensajeServidor =
  | { tipo: "estado"; id: string; estado: Estado }
  | { tipo: "respuesta"; id: string; texto: string }
  | { tipo: "error"; id: string | null; codigo: CodigoDeErrorDeTurno; mensaje: string };

function proyectoValido(proyecto: unknown): proyecto is string | null {
  if (proyecto === null) return true;
  if (typeof proyecto !== "string") return false;
  const largo = Array.from(proyecto).length;
  return largo > 0 && largo <= MAXIMO_PROYECTO;
}

function formatoValido(formato: unknown): formato is Formato {
  return FORMATOS.some((valido) => valido === formato);
}

export function analizarMensajeCliente(texto: string): MensajeCliente | null {
  if (texto.length > MAXIMO_MENSAJE) return null;
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  const mensaje = datos as Record<string, unknown>;
  const claves = Object.keys(mensaje).sort().join(",");
  const { tipo, id, proyecto, formato } = mensaje;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if ((tipo === "fin" || tipo === "cancelar") && claves === "id,tipo") return { tipo, id };
  if (tipo === "inicio" && claves === "formato,id,proyecto,tipo" && proyectoValido(proyecto) && formatoValido(formato)) {
    return { tipo, id, proyecto, formato };
  }
  return null;
}
