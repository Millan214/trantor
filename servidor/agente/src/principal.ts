import { BovedaGit } from "./boveda/git.js";
import { RUTA_TOKEN, leerTokenDeLectura } from "./boveda/token.js";
import { ARGUMENTOS_DE_CLAUDE, lanzarClaude } from "./claude/lanzador.js";
import type { ResultadoDelLanzador } from "./claude/lanzador.js";
import { ErrorDeConfiguracion, leerConfiguracion } from "./configuracion.js";
import type { Configuracion } from "./configuracion.js";
import { entornoParaClaude } from "./entorno-claude.js";
import { RAIZ_BOVEDA } from "./proyectos.js";
import { crearServidor } from "./servidor.js";
import { CupoDeTurnos } from "./turno/cupo.js";
import { OrquestadorDeTurnos } from "./turno/orquestador.js";

const CUARENTENA = "/datos/cuarentena";
const CONSUMO = "/datos/agente/consumo-turnos.json";
const PLAZO_CLAUDE_MS = 120_000;

function salirConError(mensaje: string, codigo: number): never {
  process.stderr.write(`error: ${mensaje}\n`);
  process.exit(codigo);
}

function anotar(linea: string): void {
  process.stdout.write(`${linea}\n`);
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

function lanzar(entrada: string, senal: AbortSignal): Promise<ResultadoDelLanzador> {
  let entorno: Record<string, string>;
  try {
    entorno = entornoParaClaude(process.env);
  } catch {
    return Promise.resolve({ tipo: "no-lanzado" });
  }
  return lanzarClaude({ argumentos: ARGUMENTOS_DE_CLAUDE, cwd: RAIZ_BOVEDA, entorno, entrada, plazoMs: PLAZO_CLAUDE_MS, senal });
}

const configuracion = configurar();
const lectura = await leerTokenDeLectura(RUTA_TOKEN);
if (lectura.token !== null) anotar("agente: token de lectura cargado");
else if (lectura.motivo === "ausente") anotar("agente: sin token de lectura; los turnos no traerán lo de casa");
else anotar(`agente: token de lectura descartado (${lectura.motivo ?? "desconocido"}); los turnos no traerán lo de casa`);

const boveda = new BovedaGit({
  raiz: RAIZ_BOVEDA,
  urlOrigen: configuracion.urlBoveda,
  cuarentena: CUARENTENA,
  token: lectura.token,
  protocolos: configuracion.protocolos,
});
anotar(`agente: copia de la bóveda ${await boveda.recuperar()}`);

const orquestador = new OrquestadorDeTurnos({
  raizBoveda: RAIZ_BOVEDA,
  boveda,
  cupo: new CupoDeTurnos({ archivo: CONSUMO, tope: configuracion.turnosDiarios, topeCosteUsd: configuracion.topeCosteUsd }),
  lanzar,
  registrar: anotar,
});

const servidor = crearServidor({
  clavePublica: configuracion.clavePublica,
  raizBoveda: RAIZ_BOVEDA,
  turno: (peticion, senal) => orquestador.atender(peticion, senal),
});

servidor.on("error", (error: NodeJS.ErrnoException) => {
  salirConError(`el servidor del agente no puede escuchar en [${configuracion.direccion}]:${configuracion.puerto} (${error.code ?? error.message})`, 1);
});

servidor.listen({ port: configuracion.puerto, host: configuracion.direccion, ipv6Only: false }, () => {
  anotar(`agente: escuchando en [${configuracion.direccion}]:${configuracion.puerto} con uid ${process.getuid?.() ?? "desconocido"}`);
});

function parar(): void {
  servidor.close(() => process.exit(0));
  servidor.closeAllConnections();
}

process.on("SIGTERM", parar);
process.on("SIGINT", parar);
