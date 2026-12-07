import type { FalloDeSintesis } from "./sintetizador.js";
import type { FalloDeTranscripcion } from "./transcriptor.js";

export type MotivoDeRechazo = "sin-voz" | "sin-transcriptor" | "tope-diario" | "cupo-ilegible" | "cancelada" | "interno" | FalloDeTranscripcion;

export type MotivoSinHablar = "creditos-agotados" | "tope-diario" | "cupo-ilegible" | "cancelada" | "interno" | "preferencia" | FalloDeSintesis;

export interface UsoDeVoz {
  evento: "transcrita" | "rechazada";
  motivo: MotivoDeRechazo | null;
  dispositivo: string;
  segundos: number;
  ms: number;
  hoy: number;
}

export interface UsoDeSintesis {
  evento: "hablada" | "sin-hablar";
  motivo: MotivoSinHablar | null;
  dispositivo: string;
  caracteres: number;
  creditos: number | null;
  bytes: number;
  ms: number;
  hoy: number;
}

export type RegistroDeVoz = (uso: UsoDeVoz | UsoDeSintesis) => void;

export function crearRegistroDeVoz(salida: (linea: string) => void): RegistroDeVoz {
  return (uso) => {
    if ("caracteres" in uso) {
      const { evento, motivo, dispositivo, caracteres, creditos, bytes, ms, hoy } = uso;
      salida(`voz: ${JSON.stringify({ evento, motivo, dispositivo, caracteres, creditos, bytes, ms, hoy })}\n`);
      return;
    }
    const { evento, motivo, dispositivo, segundos, ms, hoy } = uso;
    salida(`voz: ${JSON.stringify({ evento, motivo, dispositivo, segundos, ms, hoy })}\n`);
  };
}
