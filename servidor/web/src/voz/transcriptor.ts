import type { Formato } from "../protocolo.js";

export const FALLOS_DE_TRANSCRIPCION = ["sin-creditos", "limitada", "no-disponible", "tiempo", "respuesta"] as const;

export type FalloDeTranscripcion = (typeof FALLOS_DE_TRANSCRIPCION)[number];

const EXPLICACIONES: Readonly<Record<FalloDeTranscripcion, string>> = {
  "sin-creditos": "el transcriptor rechaza la clave o no le quedan créditos",
  limitada: "el transcriptor limita las peticiones",
  "no-disponible": "el transcriptor no responde",
  tiempo: "el transcriptor ha tardado demasiado",
  respuesta: "el transcriptor ha dado una respuesta inesperada",
};

export class ErrorDeTranscripcion extends Error {
  constructor(readonly fallo: FalloDeTranscripcion) {
    super(EXPLICACIONES[fallo]);
    this.name = "ErrorDeTranscripcion";
  }
}

export interface Transcriptor {
  transcribir(audio: Buffer, formato: Formato, señal: AbortSignal): Promise<string>;
}
