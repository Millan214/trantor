import { chmod, lstat, unlink } from "node:fs/promises";
import type { Aplicacion } from "./aplicacion.js";
import type { Escucha } from "./configuracion.js";

async function quitarSocketViejo(ruta: string): Promise<void> {
  try {
    const estado = await lstat(ruta);
    if (!estado.isSocket()) throw new Error("SOCKET_WEB apunta a algo que existe y no es un socket; no lo borro");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  await unlink(ruta);
}

export async function escuchar(aplicacion: Aplicacion, escucha: Escucha): Promise<void> {
  if (escucha.tipo === "tcp") {
    await aplicacion.listen({ host: escucha.direccion, port: escucha.puerto });
    return;
  }
  await quitarSocketViejo(escucha.ruta);
  const anterior = process.umask(0o177);
  try {
    await aplicacion.listen({ path: escucha.ruta });
  } finally {
    process.umask(anterior);
  }
  await chmod(escucha.ruta, 0o600);
}
