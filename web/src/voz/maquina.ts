import { CODIGOS_CON_RESPALDO } from "../protocolo";
import type { CodigoDeErrorDeTurno } from "../protocolo";

export type FaseDeVoz = "reposo" | "pidiendo-permiso" | "escuchando" | "enviando" | "transcribiendo" | "pensando" | "error";

export interface EstadoDeVoz {
  fase: FaseDeVoz;
  turno: string | null;
  respuesta: string | null;
  error: string | null;
  transcripcion: string | null;
  escribir: boolean;
}

export type EventoDeVoz =
  | { tipo: "pulsar" }
  | { tipo: "microfono-listo"; turno: string }
  | { tipo: "grabacion-terminada" }
  | { tipo: "transcribiendo"; turno: string }
  | { tipo: "transcripcion"; turno: string; texto: string }
  | { tipo: "pensando"; turno: string }
  | { tipo: "respuesta"; turno: string; texto: string }
  | { tipo: "error-de-turno"; turno: string | null; codigo: CodigoDeErrorDeTurno; mensaje: string }
  | { tipo: "fallo"; mensaje: string }
  | { tipo: "conexion-perdida" }
  | { tipo: "alternar-escritura" }
  | { tipo: "texto-enviado"; turno: string };

export const MENSAJE_CONEXION_PERDIDA = "Se ha perdido la conexión con el servidor.";

export const ESTADO_INICIAL: EstadoDeVoz = { fase: "reposo", turno: null, respuesta: null, error: null, transcripcion: null, escribir: false };

const CON_TURNO: ReadonlySet<FaseDeVoz> = new Set(["escuchando", "enviando", "transcribiendo", "pensando"]);
const LIBRES: ReadonlySet<FaseDeVoz> = new Set(["reposo", "error"]);
const RESPALDO: ReadonlySet<CodigoDeErrorDeTurno> = new Set(CODIGOS_CON_RESPALDO);

function aError(estado: EstadoDeVoz, mensaje: string, escribir = estado.escribir): EstadoDeVoz {
  return { ...estado, fase: "error", turno: null, error: mensaje, escribir };
}

function delTurno(estado: EstadoDeVoz, turno: string): boolean {
  return CON_TURNO.has(estado.fase) && estado.turno === turno;
}

export function transicion(estado: EstadoDeVoz, evento: EventoDeVoz): EstadoDeVoz {
  switch (evento.tipo) {
    case "pulsar":
      if (LIBRES.has(estado.fase)) return { ...estado, fase: "pidiendo-permiso", turno: null, error: null, transcripcion: null };
      if (estado.fase === "escuchando") return { ...estado, fase: "enviando" };
      return estado;
    case "microfono-listo":
      return estado.fase === "pidiendo-permiso" ? { ...estado, fase: "escuchando", turno: evento.turno } : estado;
    case "grabacion-terminada":
      return estado.fase === "escuchando" ? { ...estado, fase: "enviando" } : estado;
    case "transcribiendo":
      return delTurno(estado, evento.turno) && estado.fase === "enviando" ? { ...estado, fase: "transcribiendo" } : estado;
    case "transcripcion":
      return delTurno(estado, evento.turno) && estado.fase !== "pensando" ? { ...estado, transcripcion: evento.texto } : estado;
    case "pensando":
      return delTurno(estado, evento.turno) && estado.fase !== "pensando" ? { ...estado, fase: "pensando" } : estado;
    case "respuesta":
      return delTurno(estado, evento.turno) ? { ...estado, fase: "reposo", turno: null, respuesta: evento.texto, error: null } : estado;
    case "error-de-turno":
      if (!CON_TURNO.has(estado.fase)) return estado;
      if (evento.turno !== null && evento.turno !== estado.turno) return estado;
      return aError(estado, evento.mensaje, estado.escribir || RESPALDO.has(evento.codigo));
    case "fallo":
      return aError(estado, evento.mensaje);
    case "conexion-perdida":
      return LIBRES.has(estado.fase) ? estado : aError(estado, MENSAJE_CONEXION_PERDIDA);
    case "alternar-escritura":
      return { ...estado, escribir: !estado.escribir };
    case "texto-enviado":
      return LIBRES.has(estado.fase) ? { ...estado, fase: "pensando", turno: evento.turno, error: null, transcripcion: null } : estado;
  }
}
