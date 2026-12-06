import type { OpcionesDeAplicacion } from "../src/aplicacion.js";

export const ORIGEN_DE_PRUEBA = "https://giskard.tailnet-abc.ts.net";

export async function opcionesDePrueba(): Promise<OpcionesDeAplicacion> {
  return { origenWeb: ORIGEN_DE_PRUEBA };
}
