import { useSyncExternalStore } from "react";

const MENOS_MOVIMIENTO = "(prefers-reduced-motion: reduce)";

function consulta(): MediaQueryList | null {
  const buscar = (globalThis as { matchMedia?: typeof matchMedia }).matchMedia;
  return typeof buscar === "function" ? buscar.call(globalThis, MENOS_MOVIMIENTO) : null;
}

export function animacionesPermitidas(): boolean {
  return consulta()?.matches !== true;
}

function suscribir(avisar: () => void): () => void {
  const actual = consulta();
  if (actual === null) return () => undefined;
  actual.addEventListener("change", avisar);
  return () => actual.removeEventListener("change", avisar);
}

export function useAnimaciones(): boolean {
  return useSyncExternalStore(suscribir, animacionesPermitidas, () => true);
}
