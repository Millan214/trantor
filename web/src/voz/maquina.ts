import { AVISOS_DE_BOVEDA, AVISOS_SIN_VOZ, CODIGOS_CON_RESPALDO } from "../protocolo";
import type { AvisoDeBoveda, CodigoDeErrorDeTurno, MotivoSinVoz } from "../protocolo";

export type FaseDeVoz = "reposo" | "pidiendo-permiso" | "escuchando" | "enviando" | "transcribiendo" | "pensando" | "error";

export type VozDeSalida = "callada" | "preparando" | "hablando";

export type FuenteDeVoz = "elevenlabs" | "local";

export interface GuardadoEnLaBoveda {
  archivos: string[];
  aviso: string | null;
}

export interface EstadoDeVoz {
  fase: FaseDeVoz;
  turno: string | null;
  respuesta: string | null;
  error: string | null;
  transcripcion: string | null;
  escribir: boolean;
  voz: VozDeSalida;
  fuenteDeVoz: FuenteDeVoz | null;
  turnoDeVoz: string | null;
  avisoDeVoz: string | null;
  boveda: GuardadoEnLaBoveda | null;
}

export type EventoDeVoz =
  | { tipo: "pulsar" }
  | { tipo: "microfono-listo"; turno: string }
  | { tipo: "grabacion-terminada" }
  | { tipo: "transcribiendo"; turno: string }
  | { tipo: "transcripcion"; turno: string; texto: string }
  | { tipo: "pensando"; turno: string }
  | { tipo: "respuesta"; turno: string; texto: string }
  | { tipo: "boveda"; turno: string; archivos: string[]; aviso: AvisoDeBoveda | null }
  | { tipo: "error-de-turno"; turno: string | null; codigo: CodigoDeErrorDeTurno; mensaje: string }
  | { tipo: "fallo"; mensaje: string }
  | { tipo: "conexion-perdida" }
  | { tipo: "alternar-escritura" }
  | { tipo: "texto-enviado"; turno: string }
  | { tipo: "voz-preparada"; turno: string }
  | { tipo: "voz-suena"; turno: string; fuente: FuenteDeVoz }
  | { tipo: "voz-acabada"; turno: string; sonado: boolean; fuente: FuenteDeVoz }
  | { tipo: "voz-no"; turno: string; motivo: MotivoSinVoz }
  | { tipo: "voz-local"; turno: string; motivo: MotivoSinVoz | null }
  | { tipo: "sin-voz-local"; turno: string }
  | { tipo: "callar" };

export const MENSAJE_CONEXION_PERDIDA = "Se ha perdido la conexión con el servidor.";

export const AVISOS_DE_RESPALDO: Readonly<Record<MotivoSinVoz, string>> = {
  "sin-creditos": "Uso la voz del móvil: se han acabado los créditos de ElevenLabs.",
  "tope-diario": "Uso la voz del móvil: hoy ya se ha gastado el cupo de ElevenLabs.",
  fallida: "Uso la voz del móvil: ElevenLabs no ha podido leer la respuesta.",
  "sin-sintetizador": "Uso la voz del móvil: ElevenLabs no está activado.",
};

export const AVISO_LOCAL_FALLIDA = "La voz del móvil no ha podido leer la respuesta.";
export const AVISO_SIN_VOZ_LOCAL = "Este móvil no tiene una voz en español. La respuesta está escrita.";

const CALLADA = { voz: "callada", fuenteDeVoz: null, turnoDeVoz: null, avisoDeVoz: null } as const;

export const ESTADO_INICIAL: EstadoDeVoz = { fase: "reposo", turno: null, respuesta: null, error: null, transcripcion: null, escribir: false, ...CALLADA, boveda: null };

const CON_TURNO: ReadonlySet<FaseDeVoz> = new Set(["escuchando", "enviando", "transcribiendo", "pensando"]);
const LIBRES: ReadonlySet<FaseDeVoz> = new Set(["reposo", "error"]);
const RESPALDO: ReadonlySet<CodigoDeErrorDeTurno> = new Set(CODIGOS_CON_RESPALDO);

function aError(estado: EstadoDeVoz, mensaje: string, escribir = estado.escribir): EstadoDeVoz {
  return { ...estado, fase: "error", turno: null, error: mensaje, escribir };
}

function deLaVoz(estado: EstadoDeVoz, turno: string, fuente: FuenteDeVoz): boolean {
  return estado.turnoDeVoz === turno && (estado.fuenteDeVoz === null || estado.fuenteDeVoz === fuente);
}

function delTurno(estado: EstadoDeVoz, turno: string): boolean {
  return CON_TURNO.has(estado.fase) && estado.turno === turno;
}

export function transicion(estado: EstadoDeVoz, evento: EventoDeVoz): EstadoDeVoz {
  switch (evento.tipo) {
    case "pulsar":
      if (LIBRES.has(estado.fase)) return { ...estado, ...CALLADA, fase: "pidiendo-permiso", turno: null, error: null, transcripcion: null, boveda: null };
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
        ? { ...estado, ...CALLADA, fase: "reposo", turno: null, respuesta: evento.texto, error: null, turnoDeVoz: evento.turno }
        : estado;
    case "boveda":
      return delTurno(estado, evento.turno)
        ? { ...estado, boveda: { archivos: evento.archivos, aviso: evento.aviso === null ? null : AVISOS_DE_BOVEDA[evento.aviso] } }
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
      return LIBRES.has(estado.fase) ? { ...estado, ...CALLADA, fase: "pensando", turno: evento.turno, error: null, transcripcion: null, boveda: null } : estado;
    case "voz-preparada":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "preparando", fuenteDeVoz: "elevenlabs", avisoDeVoz: null } : estado;
    case "voz-suena":
      return deLaVoz(estado, evento.turno, evento.fuente) ? { ...estado, voz: "hablando", fuenteDeVoz: evento.fuente } : estado;
    case "voz-acabada":
      if (!deLaVoz(estado, evento.turno, evento.fuente)) return estado;
      if (evento.sonado) return { ...estado, voz: "callada", fuenteDeVoz: null };
      return { ...estado, voz: "callada", fuenteDeVoz: null, avisoDeVoz: evento.fuente === "local" ? AVISO_LOCAL_FALLIDA : AVISOS_SIN_VOZ.fallida };
    case "voz-no":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "callada", fuenteDeVoz: null, avisoDeVoz: AVISOS_SIN_VOZ[evento.motivo] } : estado;
    case "voz-local":
      if (estado.turnoDeVoz !== evento.turno) return estado;
      return { ...estado, voz: "preparando", fuenteDeVoz: "local", avisoDeVoz: evento.motivo === null ? null : AVISOS_DE_RESPALDO[evento.motivo] };
    case "sin-voz-local":
      return estado.turnoDeVoz === evento.turno ? { ...estado, voz: "callada", fuenteDeVoz: null, avisoDeVoz: AVISO_SIN_VOZ_LOCAL } : estado;
    case "callar":
      return { ...estado, voz: "callada", fuenteDeVoz: null, turnoDeVoz: null };
  }
}
