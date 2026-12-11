export const FORMATOS = ["audio/webm;codecs=opus", "audio/mp4"] as const;
export const ESTADOS = ["recibiendo", "transcribiendo", "pensando"] as const;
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
  "sin-voz",
  "transcripcion-fallida",
  "sin-creditos",
  "tope-diario",
  "sin-transcriptor",
  "agente-ocupado",
  "agente-no-disponible",
  "agente-fallido",
  "tope-de-turnos",
] as const;

export type Formato = (typeof FORMATOS)[number];
export type Estado = (typeof ESTADOS)[number];
export type CodigoDeErrorDeTurno = (typeof CODIGOS_DE_ERROR)[number];

export const CODIGOS_CON_RESPALDO = ["sin-voz", "transcripcion-fallida", "sin-creditos", "tope-diario", "sin-transcriptor"] as const satisfies readonly CodigoDeErrorDeTurno[];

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
  "sin-voz": "No he oído nada. Vuelve a hablar o escríbelo.",
  "transcripcion-fallida": "No he podido pasar la voz a texto. Escríbelo, por favor.",
  "sin-creditos": "Se han acabado los créditos para entender la voz. Escríbelo, por favor.",
  "tope-diario": "Hoy ya he transcrito todos los minutos permitidos. Escríbelo, por favor.",
  "sin-transcriptor": "La transcripción de voz no está activada. Escríbelo, por favor.",
  "agente-ocupado": "Estoy con otra petición. Prueba en un momento.",
  "agente-no-disponible": "El asistente no está disponible ahora mismo.",
  "agente-fallido": "El asistente no ha podido terminar la petición.",
  "tope-de-turnos": "Hoy ya he atendido todas las peticiones permitidas.",
};

export const AVISOS_DE_BOVEDA_CONOCIDOS = ["sin-sincronizar", "conflicto", "sin-guardar", "rechazado"] as const;

export type AvisoDeBoveda = (typeof AVISOS_DE_BOVEDA_CONOCIDOS)[number];

export const AVISOS_DE_BOVEDA: Readonly<Record<AvisoDeBoveda, string>> = {
  "sin-sincronizar": "No he podido traer lo de casa.",
  conflicto: "Lo de casa choca con lo de aquí: sigo con la copia anterior.",
  "sin-guardar": "No he podido guardar los cambios en la bóveda.",
  rechazado: "He apartado algún cambio que no me está permitido guardar.",
};

export const MAXIMO_ARCHIVOS_GUARDADOS = 10;

export const LIMITES = {
  trama: 64 * 1024,
  bytesPorTurno: 1024 * 1024,
  duracionMs: 120_000,
  silencioMs: 10_000,
  turnosPorMinuto: 10,
  socketsPorDispositivo: 3,
  pingMs: 30_000,
} as const;

export const CIERRES = { revocado: 4001, caducado: 4002 } as const;

export const FORMATO_DE_VOZ = "audio/mpeg";
export const TRAMA_DE_VOZ = 16 * 1024;
export const MAXIMO_VOZ = 1024 * 1024;
export const MOTIVOS_SIN_VOZ = ["sin-creditos", "tope-diario", "fallida", "sin-sintetizador"] as const;

export type MotivoSinVoz = (typeof MOTIVOS_SIN_VOZ)[number];

export const AVISOS_SIN_VOZ: Readonly<Record<MotivoSinVoz, string>> = {
  "sin-creditos": "Se han acabado los créditos de la voz. La respuesta está escrita.",
  "tope-diario": "Hoy ya he hablado todo lo permitido. La respuesta está escrita.",
  fallida: "No he podido leer la respuesta en voz alta.",
  "sin-sintetizador": "La voz de salida no está activada.",
};

export const PREFERENCIAS_DE_VOZ = ["elevenlabs", "local", "callada"] as const;

export type PreferenciaDeVoz = (typeof PREFERENCIAS_DE_VOZ)[number];

export const MAXIMO_PROYECTO = 60;
export const MAXIMO_TEXTO = 2000;
const MAXIMO_MENSAJE = 8192;
const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u;
const HAY_INVISIBLES = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ud800-\udfff]/u;
const INVISIBLES = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ud800-\udfff]/gu;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type MensajeCliente =
  | { tipo: "inicio"; id: string; proyecto: string | null; formato: Formato; voz?: PreferenciaDeVoz }
  | { tipo: "fin"; id: string }
  | { tipo: "cancelar"; id: string }
  | { tipo: "texto"; id: string; proyecto: string | null; texto: string; voz?: PreferenciaDeVoz };

export type MensajeServidor =
  | { tipo: "estado"; id: string; estado: Estado }
  | { tipo: "transcripcion"; id: string; texto: string }
  | { tipo: "respuesta"; id: string; texto: string }
  | { tipo: "boveda"; id: string; archivos: string[]; aviso: AvisoDeBoveda | null }
  | { tipo: "voz"; id: string; formato: typeof FORMATO_DE_VOZ }
  | { tipo: "voz-fin"; id: string; bytes: number }
  | { tipo: "voz-no"; id: string; motivo: MotivoSinVoz }
  | { tipo: "error"; id: string | null; codigo: CodigoDeErrorDeTurno; mensaje: string };

function proyectoValido(proyecto: unknown): proyecto is string | null {
  if (proyecto === null) return true;
  if (typeof proyecto !== "string") return false;
  const largo = Array.from(proyecto).length;
  return largo > 0 && largo <= MAXIMO_PROYECTO;
}

function preferenciaValida(voz: unknown): voz is PreferenciaDeVoz {
  return PREFERENCIAS_DE_VOZ.some((valida) => valida === voz);
}

function formatoValido(formato: unknown): formato is Formato {
  return FORMATOS.some((valido) => valido === formato);
}

export function quitarInvisibles(texto: string): string {
  return texto.replace(INVISIBLES, "").normalize("NFC");
}

function textoValido(texto: unknown): texto is string {
  if (typeof texto !== "string" || CONTROL_SALVO_SALTO.test(texto) || HAY_INVISIBLES.test(texto)) return false;
  const largo = Array.from(texto).length;
  return largo > 0 && largo <= MAXIMO_TEXTO;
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
  const { tipo, id, proyecto, formato, texto: contenido, voz } = mensaje;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const conVoz = "voz" in mensaje;
  if (conVoz && !preferenciaValida(voz)) return null;
  const preferencia = conVoz ? { voz: voz as PreferenciaDeVoz } : {};
  const claves = Object.keys(mensaje)
    .filter((clave) => clave !== "voz")
    .sort()
    .join(",");
  if ((tipo === "fin" || tipo === "cancelar") && !conVoz && claves === "id,tipo") return { tipo, id };
  if (tipo === "inicio" && claves === "formato,id,proyecto,tipo" && proyectoValido(proyecto) && formatoValido(formato)) {
    return { tipo, id, proyecto, formato, ...preferencia };
  }
  const normalizado = typeof contenido === "string" && !HAY_INVISIBLES.test(contenido) ? contenido.normalize("NFC") : contenido;
  if (tipo === "texto" && claves === "id,proyecto,texto,tipo" && proyectoValido(proyecto) && textoValido(normalizado)) {
    return { tipo, id, proyecto, texto: normalizado, ...preferencia };
  }
  return null;
}

export const MAXIMO_HABLADO = 600;

const CONTROLES = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;
const ENLACE = /!?\[([^\]]*)\]\([^)]*\)/gu;
const TITULO = /^[ \t]*#{1,6}[ \t]+/gmu;
const CITA = /^[ \t]*(?:>[ \t]?)+/gmu;
const VINETA = /^[ \t]*[-*+][ \t]+/gmu;
const MARCAS = /[*_`~]+/gu;
const ESPACIOS = /\s+/gu;
const FIN_DE_FRASE = /[.!?…]/u;

export function largoParaVoz(texto: string): number {
  return Math.max(Array.from(texto).length, texto.length);
}

function prefijo(texto: string, maximo: number): string {
  let resultado = "";
  for (const caracter of texto) {
    if (largoParaVoz(resultado + caracter) > maximo) break;
    resultado += caracter;
  }
  return resultado;
}

function cortar(texto: string, maximo: number): string {
  if (largoParaVoz(texto) <= maximo) return texto;
  const corte = prefijo(texto, maximo);
  const siguiente = texto.slice(corte.length, corte.length + 1);
  for (let indice = corte.length - 1; indice > 0; indice -= 1) {
    if (FIN_DE_FRASE.test(corte[indice] ?? "")) return corte.slice(0, indice + 1);
  }
  if (siguiente === " ") return corte;
  const espacio = corte.lastIndexOf(" ");
  return espacio > 0 ? corte.slice(0, espacio) : corte;
}

export function prepararTextoParaVoz(texto: string, maximo = MAXIMO_HABLADO): string {
  const limpio = quitarInvisibles(texto.replace(/\r\n?/gu, "\n").replace(CONTROLES, " "))
    .replace(ENLACE, "$1")
    .replace(TITULO, "")
    .replace(CITA, "")
    .replace(VINETA, "")
    .replace(MARCAS, "")
    .replace(ESPACIOS, " ")
    .trim();
  return cortar(limpio, maximo).trim();
}
