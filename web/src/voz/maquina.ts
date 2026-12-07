export type FaseDeVoz = "reposo" | "pidiendo-permiso" | "escuchando" | "enviando" | "pensando" | "error";

export interface EstadoDeVoz {
  fase: FaseDeVoz;
  turno: string | null;
  respuesta: string | null;
  error: string | null;
}

export type EventoDeVoz =
  | { tipo: "pulsar" }
  | { tipo: "microfono-listo"; turno: string }
  | { tipo: "grabacion-terminada" }
  | { tipo: "pensando"; turno: string }
  | { tipo: "respuesta"; turno: string; texto: string }
  | { tipo: "error-de-turno"; turno: string | null; mensaje: string }
  | { tipo: "fallo"; mensaje: string }
  | { tipo: "conexion-perdida" };

export const MENSAJE_CONEXION_PERDIDA = "Se ha perdido la conexión con el servidor.";

export const ESTADO_INICIAL: EstadoDeVoz = { fase: "reposo", turno: null, respuesta: null, error: null };

const CON_TURNO: ReadonlySet<FaseDeVoz> = new Set(["escuchando", "enviando", "pensando"]);

function aError(estado: EstadoDeVoz, mensaje: string): EstadoDeVoz {
  return { fase: "error", turno: null, respuesta: estado.respuesta, error: mensaje };
}

function delTurno(estado: EstadoDeVoz, turno: string): boolean {
  return CON_TURNO.has(estado.fase) && estado.turno === turno;
}

export function transicion(estado: EstadoDeVoz, evento: EventoDeVoz): EstadoDeVoz {
  switch (evento.tipo) {
    case "pulsar":
      if (estado.fase === "reposo" || estado.fase === "error") return { fase: "pidiendo-permiso", turno: null, respuesta: estado.respuesta, error: null };
      if (estado.fase === "escuchando") return { ...estado, fase: "enviando" };
      return estado;
    case "microfono-listo":
      return estado.fase === "pidiendo-permiso" ? { ...estado, fase: "escuchando", turno: evento.turno } : estado;
    case "grabacion-terminada":
      return estado.fase === "escuchando" ? { ...estado, fase: "enviando" } : estado;
    case "pensando":
      return delTurno(estado, evento.turno) && estado.fase !== "pensando" ? { ...estado, fase: "pensando" } : estado;
    case "respuesta":
      return delTurno(estado, evento.turno) ? { fase: "reposo", turno: null, respuesta: evento.texto, error: null } : estado;
    case "error-de-turno":
      if (!CON_TURNO.has(estado.fase)) return estado;
      return evento.turno === null || evento.turno === estado.turno ? aError(estado, evento.mensaje) : estado;
    case "fallo":
      return aError(estado, evento.mensaje);
    case "conexion-perdida":
      return estado.fase === "reposo" || estado.fase === "error" ? estado : aError(estado, MENSAJE_CONEXION_PERDIDA);
  }
}
