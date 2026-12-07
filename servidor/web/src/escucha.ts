import type { Aplicacion } from "./aplicacion.js";
import type { Escucha } from "./configuracion.js";

export async function escuchar(aplicacion: Aplicacion, escucha: Escucha): Promise<void> {
  await aplicacion.listen({ host: escucha.direccion, port: escucha.puerto });
}
