export const FALLOS_DE_SINTESIS = ["sin-creditos", "limitada", "no-disponible", "tiempo", "respuesta"] as const;

export type FalloDeSintesis = (typeof FALLOS_DE_SINTESIS)[number];

const EXPLICACIONES: Readonly<Record<FalloDeSintesis, string>> = {
  "sin-creditos": "el sintetizador rechaza la clave o no le quedan créditos",
  limitada: "el sintetizador limita las peticiones",
  "no-disponible": "el sintetizador no responde",
  tiempo: "el sintetizador ha tardado demasiado",
  respuesta: "el sintetizador ha dado una respuesta inesperada",
};

export class ErrorDeSintesis extends Error {
  constructor(readonly fallo: FalloDeSintesis) {
    super(EXPLICACIONES[fallo]);
    this.name = "ErrorDeSintesis";
  }
}

export interface AudioSintetizado extends AsyncIterable<Uint8Array> {
  readonly creditos: number | null;
}

export interface Sintetizador {
  readonly formato: "audio/mpeg";
  sintetizar(texto: string, señal: AbortSignal): AudioSintetizado;
}
