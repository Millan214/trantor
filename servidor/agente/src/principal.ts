import { ErrorDeConfiguracion, leerConfiguracion } from "./configuracion.js";
import type { Configuracion } from "./configuracion.js";
import { RAIZ_BOVEDA } from "./proyectos.js";
import { crearServidor } from "./servidor.js";

function salirConError(mensaje: string, codigo: number): never {
  process.stderr.write(`error: ${mensaje}\n`);
  process.exit(codigo);
}

function configurar(): Configuracion {
  try {
    return leerConfiguracion(process.env);
  } catch (error) {
    if (error instanceof ErrorDeConfiguracion) {
      salirConError(error.message, 64);
    }
    throw error;
  }
}

const configuracion = configurar();
const servidor = crearServidor({ clavePublica: configuracion.clavePublica, raizBoveda: RAIZ_BOVEDA });

servidor.on("error", (error: NodeJS.ErrnoException) => {
  salirConError(`el servidor del agente no puede escuchar en [${configuracion.direccion}]:${configuracion.puerto} (${error.code ?? error.message})`, 1);
});

servidor.listen({ port: configuracion.puerto, host: configuracion.direccion, ipv6Only: false }, () => {
  process.stdout.write(
    `agente: escuchando en [${configuracion.direccion}]:${configuracion.puerto} con uid ${process.getuid?.() ?? "desconocido"}\n`,
  );
});

function parar(): void {
  servidor.close(() => process.exit(0));
  servidor.closeAllConnections();
}

process.on("SIGTERM", parar);
process.on("SIGINT", parar);
