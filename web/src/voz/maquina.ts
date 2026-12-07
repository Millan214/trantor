import { AVISOS_SIN_VOZ, CODIGOS_CON_RESPALDO } from "../protocolo";
import type { CodigoDeErrorDeTurno, MotivoSinVoz } from "../protocolo";

export type FaseDeVoz = "reposo" | "pidiendo-permiso" | "escuchando" | "enviando" | "transcribiendo" | "pensando" | "error";

export type VozDeSalida = "callada" | "preparando" | "hablando";

export interface EstadoDeVoz {
  fase: FaseDeVoz;
  turno: string | null;
  respuesta: string | null;
  error: string | null;
  transcripcion: string | null;
  escribir: boolean;
  voz: VozDeSalida;
  turnoDeVoz: string | null;
  avisoDeVoz: string | null;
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
  | { tipo: "texto-enviado"; turno: string }
  | { tipo: "voz-preparada"; turno: string }
  | { tipo: "voz-suena"; turno: string }
  | { tipo: "voz-acabada"; turno: string; sonado: boolean }
  | { tipo: "voz-no"; turno: string; motivo: MotivoSinVoz };

export const MENSAJE_CONEXION_PERDIDA = "Se ha perdido la conexión con el servidor.";

const CALLADA = { voz: "callada", turnoDeVoz: null, avisoDeVoz: null } as const;

export const ESTADO_INICIAL: EstadoDeVoz = { fase: "reposo", turno: null, respuesta: null, error: null, transcripcion: null, escribir: false, ...CALLADA };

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
      if (LIBRES.has(estado.fase)) return { ...estado, ...CALLADA, fase: "pidiendo-permiso", turno: null, error: null, transcripcion: null };
      if (estado.fase === "escuchando") return { ...estado, ...CALLADA, fase: "enviando" };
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
      return delTurno(estado, evento.turno)
        ? { ...estado, fase: "reposo", turno: null, respuesta: evento.texto, error: null, voz: "callada", turnoDeVoz: evento.turno, avisoDeVoz: null }
        : estado;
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
      return LIBRES.has(estado.fase) ? { ...estado, ...CALLADA, fase: "pensando", turno: evento.turno, error: null, transcripcion: null } : estado;
    case "voz-preparada":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "preparando", avisoDeVoz: null } : estado;
    case "voz-suena":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "hablando" } : estado;
    case "voz-acabada":
      if (estado.turnoDeVoz !== evento.turno) return estado;
      return { ...estado, voz: "callada", avisoDeVoz: evento.sonado ? null : AVISOS_SIN_VOZ.fallida };
    case "voz-no":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "callada", avisoDeVoz: AVISOS_SIN_VOZ[evento.motivo] } : estado;
  }
}
