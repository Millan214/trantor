import { ErrorDelAgente } from "../cliente-agente.js";
import type { ClienteAgente, FalloDelAgente } from "../cliente-agente.js";
import { MAXIMO_TEXTO, quitarInvisibles } from "../protocolo.js";
import type { CodigoDeErrorDeTurno } from "../protocolo.js";
import { ErrorDeTurno } from "./turno.js";
import type { ManejadorDeTurno } from "./turno.js";

const CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;
const ESPACIOS_SEGUIDOS = / {2,}/gu;

const CODIGOS: Readonly<Record<FalloDelAgente, CodigoDeErrorDeTurno>> = {
  ocupado: "agente-ocupado",
  tope: "tope-de-turnos",
  tiempo: "sin-respuesta",
  "no-disponible": "agente-no-disponible",
  ausente: "agente-no-disponible",
  "no-autorizada": "agente-fallido",
  fallo: "agente-fallido",
  respuesta: "agente-fallido",
  "demasiado-grande": "agente-fallido",
  invalida: "agente-fallido",
  cancelado: "interno",
};

export function textoParaElAgente(texto: string): string {
  const limpio = quitarInvisibles(texto.replace(CONTROL_SALVO_SALTO, " ")).replace(ESPACIOS_SEGUIDOS, " ").trim();
  return Array.from(limpio).slice(0, MAXIMO_TEXTO).join("").trim();
}

function codigoPara(fallo: FalloDelAgente, proyecto: string | null): CodigoDeErrorDeTurno {
  if (fallo === "invalida" && proyecto !== null) return "proyecto-desconocido";
  return CODIGOS[fallo];
}

export function crearManejadorAgente(cliente: Pick<ClienteAgente, "turno">): ManejadorDeTurno {
  return async (peticion, cancelacion) => {
    const texto = textoParaElAgente(peticion.texto);
    if (texto === "") throw new ErrorDeTurno("sin-voz");
    const { id, dispositivo, proyecto, origen } = peticion;
    try {
      return await cliente.turno({ id, dispositivo, proyecto, texto, origen }, cancelacion);
    } catch (error) {
      if (error instanceof ErrorDelAgente) throw new ErrorDeTurno(codigoPara(error.fallo, proyecto));
      throw error;
    }
  };
}
