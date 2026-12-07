import { FORMATOS } from "../protocolo";
import type { Formato } from "../protocolo";

export const TROZO_MS = 500;
export const BITS_POR_SEGUNDO = 16_000;
export const DURACION_MAXIMA_MS = 120_000;

export type MotivoDeFallo = "permiso" | "sin-microfono" | "formato" | "no-soportado" | "otro";
export type MotivoDeFin = "parada" | "limite" | "fallo";

export const MENSAJES_DE_MICROFONO: Readonly<Record<MotivoDeFallo, string>> = {
  permiso: "No tengo permiso para usar el micrófono. Revísalo en los ajustes del navegador.",
  "sin-microfono": "No encuentro ningún micrófono.",
  formato: "Este navegador no graba en un formato que entienda el servidor.",
  "no-soportado": "Este navegador no puede grabar audio.",
  otro: "No he podido abrir el micrófono.",
};

export class ErrorDeMicrofono extends Error {
  constructor(readonly motivo: MotivoDeFallo) {
    super(MENSAJES_DE_MICROFONO[motivo]);
    this.name = "ErrorDeMicrofono";
  }
}

export interface OyentesDeGrabacion {
  alTrozo: (trozo: Blob) => void;
  alTerminar: (motivo: MotivoDeFin) => void;
}

export interface Microfono {
  stream: MediaStream;
  formato: Formato;
  grabar: (oyentes: OyentesDeGrabacion) => void;
  parar: () => void;
}

interface Grabador {
  readonly state: string;
  ondataavailable: ((evento: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: (() => void) | null;
  start: (trozo?: number) => void;
  stop: () => void;
}

export interface ClaseDeGrabador {
  new (stream: MediaStream, opciones: { mimeType: string; audioBitsPerSecond: number }): Grabador;
  isTypeSupported: (tipo: string) => boolean;
}

export interface EntornoDeGrabacion {
  pedirMicrofono: ((restricciones: MediaStreamConstraints) => Promise<MediaStream>) | null;
  Grabador: ClaseDeGrabador | null;
}

export function entornoDelNavegador(): EntornoDeGrabacion {
  const dispositivos = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  return {
    pedirMicrofono: dispositivos?.getUserMedia ? (restricciones) => dispositivos.getUserMedia(restricciones) : null,
    Grabador: typeof MediaRecorder === "undefined" ? null : (MediaRecorder as unknown as ClaseDeGrabador),
  };
}

export function elegirFormato(admite: (tipo: string) => boolean): Formato | null {
  return FORMATOS.find((formato) => admite(formato)) ?? null;
}

function motivoDeFallo(error: unknown): MotivoDeFallo {
  const nombre = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError") return "permiso";
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") return "sin-microfono";
  return "otro";
}

export async function abrirMicrofono(entorno: EntornoDeGrabacion = entornoDelNavegador()): Promise<Microfono> {
  const { pedirMicrofono, Grabador } = entorno;
  if (pedirMicrofono === null || Grabador === null) throw new ErrorDeMicrofono("no-soportado");
  const formato = elegirFormato((tipo) => Grabador.isTypeSupported(tipo));
  if (formato === null) throw new ErrorDeMicrofono("formato");
  let stream: MediaStream;
  try {
    stream = await pedirMicrofono({ audio: true, video: false });
  } catch (error) {
    throw new ErrorDeMicrofono(motivoDeFallo(error));
  }

  let grabador: Grabador | null = null;
  let limite: ReturnType<typeof setTimeout> | undefined;
  let motivo: MotivoDeFin = "parada";
  let terminado = false;
  let oyentesActuales: OyentesDeGrabacion | null = null;

  const liberar = (): void => {
    clearTimeout(limite);
    for (const pista of stream.getTracks()) pista.stop();
  };
  const terminar = (): void => {
    if (terminado) return;
    terminado = true;
    liberar();
    oyentesActuales?.alTerminar(motivo);
  };
  const pararGrabador = (): void => {
    try {
      if (grabador !== null && grabador.state !== "inactive") {
        grabador.stop();
        return;
      }
    } catch {
      terminar();
      return;
    }
    terminar();
  };
  const detener = (porque: MotivoDeFin): void => {
    if (terminado) return;
    motivo = porque;
    pararGrabador();
  };

  return {
    stream,
    formato,
    grabar(oyentes) {
      if (grabador !== null || terminado) return;
      oyentesActuales = oyentes;
      try {
        grabador = new Grabador(stream, { mimeType: formato, audioBitsPerSecond: BITS_POR_SEGUNDO });
      } catch {
        motivo = "fallo";
        terminar();
        return;
      }
      grabador.ondataavailable = (evento) => {
        if (evento.data.size > 0) oyentes.alTrozo(evento.data);
      };
      grabador.onstop = terminar;
      grabador.onerror = () => {
        motivo = "fallo";
        pararGrabador();
        terminar();
      };
      limite = setTimeout(() => detener("limite"), DURACION_MAXIMA_MS);
      try {
        grabador.start(TROZO_MS);
      } catch {
        motivo = "fallo";
        terminar();
      }
    },
    parar() {
      if (grabador === null) {
        terminado = true;
        liberar();
        return;
      }
      detener("parada");
    },
  };
}
