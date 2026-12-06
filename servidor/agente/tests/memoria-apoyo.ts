import type { DatosDeConversacion } from "../src/memoria/entrada.js";

export const CONVERSACION = "3f2b8c1e-9a4d-4c7e-8f1a-2b3c4d5e6f70";
export const AHORA = new Date("2026-12-06T14:30:05.123Z");

export function datosValidos(cambios: Partial<DatosDeConversacion> = {}): DatosDeConversacion {
  return {
    origen: "railway",
    conversacion: CONVERSACION,
    proyecto: "01 Projects/Trantor",
    temas: ["voz", "railway"],
    resumen: "Hablamos de la voz de respaldo.",
    decisiones: "- Probar Piper en local.",
    pendientes: "- Medir la RAM del servicio.",
    ...cambios,
  };
}
