import {
  AVISOS_DE_BOVEDA_CONOCIDOS,
  CIERRES,
  CODIGOS_DE_ERROR,
  ESTADOS,
  FORMATO_DE_VOZ,
  LIMITES,
  MAXIMO_ARCHIVOS_GUARDADOS,
  MAXIMO_VOZ,
  MENSAJES_DE_ERROR,
  MOTIVOS_SIN_VOZ,
  TRAMA_DE_VOZ,
} from "../protocolo";
import type { AvisoDeBoveda, CodigoDeErrorDeTurno, Estado, MensajeCliente, MensajeServidor, MotivoSinVoz } from "../protocolo";

export type MotivoDeCierre = "revocado" | "caducado" | "perdida";

export interface OyentesDeConexion {
  alMensaje: (mensaje: MensajeServidor) => void;
  alCerrar: (motivo: MotivoDeCierre) => void;
  alAudio: (trozo: ArrayBuffer) => void;
}

export interface Conexion {
  abrir: () => Promise<void>;
  enviar: (mensaje: MensajeCliente) => boolean;
  enviarAudio: (trozo: Blob) => boolean;
  cerrar: () => void;
}

export interface OpcionesDeConexion {
  url?: string;
  Socket?: typeof WebSocket;
}

export class ErrorDeConexion extends Error {
  constructor() {
    super("No hay conexión con el servidor.");
    this.name = "ErrorDeConexion";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAXIMO_MENSAJE = 64 * 1024;
const MAXIMO_RUTA = 120;
const ABIERTO = 1;
export const TIEMPO_DE_APERTURA_MS = 10_000;

export function urlDelSocket(ubicacion: Pick<Location, "protocol" | "host">): string {
  return `${ubicacion.protocol === "https:" ? "wss:" : "ws:"}//${ubicacion.host}/ws`;
}

function archivosValidos(archivos: unknown): archivos is string[] {
  return (
    Array.isArray(archivos) &&
    archivos.length <= MAXIMO_ARCHIVOS_GUARDADOS &&
    archivos.every((ruta) => typeof ruta === "string" && ruta !== "" && Array.from(ruta).length <= MAXIMO_RUTA)
  );
}

function avisoValido(aviso: unknown): aviso is AvisoDeBoveda | null {
  return aviso === null || AVISOS_DE_BOVEDA_CONOCIDOS.includes(aviso as AvisoDeBoveda);
}

export function analizarMensajeServidor(datos: unknown): MensajeServidor | null {
  if (typeof datos !== "string" || datos.length > MAXIMO_MENSAJE) return null;
  let valor: unknown;
  try {
    valor = JSON.parse(datos);
  } catch {
    return null;
  }
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return null;
  const { tipo, id, estado, texto, codigo, formato, bytes, motivo, archivos, aviso } = valor as Record<string, unknown>;
  const idValido = typeof id === "string" && UUID.test(id);
  if (tipo === "estado" && idValido && ESTADOS.includes(estado as Estado)) return { tipo, id, estado: estado as Estado };
  if ((tipo === "respuesta" || tipo === "transcripcion") && idValido && typeof texto === "string") return { tipo, id, texto };
  if (tipo === "boveda" && idValido && archivosValidos(archivos) && avisoValido(aviso)) return { tipo, id, archivos: [...archivos], aviso };
  if (tipo === "voz" && idValido && formato === FORMATO_DE_VOZ) return { tipo, id, formato };
  if (tipo === "voz-fin" && idValido && typeof bytes === "number" && Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= MAXIMO_VOZ) return { tipo, id, bytes };
  if (tipo === "voz-no" && idValido && MOTIVOS_SIN_VOZ.includes(motivo as MotivoSinVoz)) return { tipo, id, motivo: motivo as MotivoSinVoz };
  if (tipo === "error" && (idValido || id === null) && CODIGOS_DE_ERROR.includes(codigo as CodigoDeErrorDeTurno)) {
    const conocido = codigo as CodigoDeErrorDeTurno;
    return { tipo, id: id as string | null, codigo: conocido, mensaje: MENSAJES_DE_ERROR[conocido] };
  }
  return null;
}

function motivoDeCierre(codigo: number): MotivoDeCierre {
  if (codigo === CIERRES.revocado) return "revocado";
  if (codigo === CIERRES.caducado) return "caducado";
  return "perdida";
}

export function crearConexion(oyentes: OyentesDeConexion, opciones: OpcionesDeConexion = {}): Conexion {
  const Socket = opciones.Socket ?? WebSocket;
  let socket: WebSocket | null = null;
  let apertura: Promise<void> | null = null;

  const abierto = (): boolean => socket !== null && socket.readyState === ABIERTO;

  function abrir(): Promise<void> {
    if (abierto()) return Promise.resolve();
    if (apertura !== null) return apertura;
    const nuevo = new Socket(opciones.url ?? urlDelSocket(location));
    nuevo.binaryType = "arraybuffer";
    socket = nuevo;
    apertura = new Promise<void>((resolver, rechazar) => {
      let abriose = false;
      const plazo = setTimeout(() => {
        if (socket === nuevo) socket = null;
        apertura = null;
        nuevo.close(1000);
        rechazar(new ErrorDeConexion());
      }, TIEMPO_DE_APERTURA_MS);
      nuevo.onopen = () => {
        clearTimeout(plazo);
        abriose = true;
        apertura = null;
        resolver();
      };
      nuevo.onerror = () => undefined;
      nuevo.onmessage = (evento: MessageEvent) => {
        if (socket !== nuevo) return;
        if (evento.data instanceof ArrayBuffer) {
          if (evento.data.byteLength <= TRAMA_DE_VOZ) oyentes.alAudio(evento.data);
          return;
        }
        const mensaje = analizarMensajeServidor(evento.data);
        if (mensaje !== null) oyentes.alMensaje(mensaje);
      };
      nuevo.onclose = (evento: CloseEvent) => {
        clearTimeout(plazo);
        const propio = socket === nuevo;
        if (propio) socket = null;
        if (!abriose) {
          apertura = null;
          rechazar(new ErrorDeConexion());
          return;
        }
        if (propio) oyentes.alCerrar(motivoDeCierre(evento.code));
      };
    });
    return apertura;
  }

  return {
    abrir,
    enviar(mensaje) {
      if (!abierto()) return false;
      (socket as WebSocket).send(JSON.stringify(mensaje));
      return true;
    },
    enviarAudio(trozo) {
      if (!abierto()) return false;
      for (let inicio = 0; inicio < trozo.size; inicio += LIMITES.trama) {
        (socket as WebSocket).send(trozo.slice(inicio, inicio + LIMITES.trama));
      }
      return true;
    },
    cerrar() {
      const actual = socket;
      socket = null;
      apertura = null;
      actual?.close(1000);
    },
  };
}
