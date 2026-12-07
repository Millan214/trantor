import { PREFERENCIAS_DE_VOZ } from "../protocolo";
import type { PreferenciaDeVoz } from "../protocolo";

export const CLAVE_DE_PREFERENCIA = "giskard.voz";
export const PREFERENCIA_POR_DEFECTO: PreferenciaDeVoz = "elevenlabs";

type Almacen = Pick<Storage, "getItem" | "setItem">;

function almacenDelNavegador(): Almacen | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function leerPreferencia(almacen: Almacen | null = almacenDelNavegador()): PreferenciaDeVoz {
  let guardada: string | null = null;
  try {
    guardada = almacen?.getItem(CLAVE_DE_PREFERENCIA) ?? null;
  } catch {
    return PREFERENCIA_POR_DEFECTO;
  }
  return PREFERENCIAS_DE_VOZ.find((valida) => valida === guardada) ?? PREFERENCIA_POR_DEFECTO;
}

export function guardarPreferencia(preferencia: PreferenciaDeVoz, almacen: Almacen | null = almacenDelNavegador()): void {
  try {
    almacen?.setItem(CLAVE_DE_PREFERENCIA, preferencia);
  } catch {
    return;
  }
}
