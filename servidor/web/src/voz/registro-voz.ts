import type { FalloDeTranscripcion } from "./transcriptor.js";

export type MotivoDeRechazo = "sin-voz" | "sin-transcriptor" | "tope-diario" | "cupo-ilegible" | "cancelada" | "interno" | FalloDeTranscripcion;

export interface UsoDeVoz {
  evento: "transcrita" | "rechazada";
  motivo: MotivoDeRechazo | null;
  dispositivo: string;
  segundos: number;
  ms: number;
  hoy: number;
}

export type RegistroDeVoz = (uso: UsoDeVoz) => void;

export function crearRegistroDeVoz(salida: (linea: string) => void): RegistroDeVoz {
  return (uso) => {
    const { evento, motivo, dispositivo, segundos, ms, hoy } = uso;
    salida(`voz: ${JSON.stringify({ evento, motivo, dispositivo, segundos, ms, hoy })}\n`);
  };
}
