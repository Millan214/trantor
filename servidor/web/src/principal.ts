import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crearAplicacion } from "./aplicacion.js";
import { clavePublicaDe } from "./clave-privada.js";
import { ErrorDelAgente, crearClienteAgente } from "./cliente-agente.js";
import { ErrorDeConfiguracion, leerConfiguracion } from "./configuracion.js";
import type { Configuracion } from "./configuracion.js";
import { escuchar } from "./escucha.js";

const CARPETA_PUBLICA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "publico");

function salirConError(mensaje: string, codigo: number): never {
  process.stderr.write(`error: ${mensaje}\n`);
  process.exit(codigo);
}

function configurar(): Configuracion {
  try {
    return leerConfiguracion(process.env, Date.now());
  } catch (error) {
    if (error instanceof ErrorDeConfiguracion) salirConError(error.message, 64);
    throw error;
  }
}

const configuracion = configurar();
const cliente = crearClienteAgente({ url: configuracion.urlAgente, clavePrivada: configuracion.clavePrivada });
process.stdout.write(`web: clave pública ${clavePublicaDe(configuracion.clavePrivada)}\n`);
try {
  await cliente.salud();
  process.stdout.write("web: /salud firmada del agente: correcta\n");
} catch (error) {
  if (!(error instanceof ErrorDelAgente)) throw error;
  process.stdout.write(`web: /salud firmada del agente: ${error.fallo}\n`);
}

const aplicacion = await crearAplicacion({
  origenWeb: configuracion.origenWeb,
  registroDePeticiones: process.stdout,
  ...(existsSync(CARPETA_PUBLICA) ? { carpetaPublica: CARPETA_PUBLICA } : {}),
});

try {
  await escuchar(aplicacion, configuracion.escucha);
} catch (error) {
  salirConError(`la web no puede escuchar (${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`, 1);
}
const donde = configuracion.escucha.tipo === "socket" ? configuracion.escucha.ruta : `${configuracion.escucha.direccion}:${configuracion.escucha.puerto}`;
process.stdout.write(`web: escuchando en ${donde} con uid ${process.getuid?.() ?? "desconocido"}\n`);

function parar(): void {
  aplicacion.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
}

process.on("SIGTERM", parar);
process.on("SIGINT", parar);
