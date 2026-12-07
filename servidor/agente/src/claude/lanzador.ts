import { spawn } from "node:child_process";
import { INSTRUCCIONES } from "./instrucciones.js";

export const MODELO = "sonnet";
export const MAXIMO_TURNOS = 8;
export const HERRAMIENTAS = "Read,Glob,Grep,Edit,Write";

export const ARGUMENTOS_DE_CLAUDE: readonly string[] = [
  "-p",
  "--output-format",
  "json",
  "--max-turns",
  String(MAXIMO_TURNOS),
  "--model",
  MODELO,
  "--append-system-prompt",
  INSTRUCCIONES,
  "--tools",
  HERRAMIENTAS,
  "--strict-mcp-config",
  "--no-session-persistence",
];

export interface OpcionesDelLanzador {
  ejecutable?: string;
  argumentos: readonly string[];
  cwd: string;
  entorno: Record<string, string>;
  entrada: string;
  plazoMs: number;
  senal?: AbortSignal;
  graciaMs?: number;
  maximoSalida?: number;
}

export type ResultadoDelLanzador =
  | { tipo: "terminado"; codigo: number | null; salida: string; bytesError: number }
  | { tipo: "plazo" }
  | { tipo: "cancelado" }
  | { tipo: "demasiado-grande" }
  | { tipo: "no-lanzado" };

type Motivo = "plazo" | "cancelado" | "demasiado-grande";

const GRACIA_MS = 3_000;
const MAXIMO_SALIDA = 256 * 1024;

function senalarGrupo(pid: number | undefined, senal: NodeJS.Signals): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid, senal);
  } catch {
    return;
  }
}

export function lanzarClaude(opciones: OpcionesDelLanzador): Promise<ResultadoDelLanzador> {
  if (opciones.senal?.aborted === true) return Promise.resolve({ tipo: "cancelado" });
  const maximoSalida = opciones.maximoSalida ?? MAXIMO_SALIDA;
  return new Promise((resolver) => {
    const hijo = spawn(opciones.ejecutable ?? "claude", [...opciones.argumentos], {
      cwd: opciones.cwd,
      env: opciones.entorno,
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const trozos: Buffer[] = [];
    let bytesSalida = 0;
    let bytesError = 0;
    let motivo: Motivo | null = null;
    let resuelto = false;
    let matar: NodeJS.Timeout | undefined;

    const terminar = (nuevo: Motivo): void => {
      if (motivo !== null) return;
      motivo = nuevo;
      senalarGrupo(hijo.pid, "SIGTERM");
      matar = setTimeout(() => senalarGrupo(hijo.pid, "SIGKILL"), opciones.graciaMs ?? GRACIA_MS);
    };
    const alCancelar = (): void => terminar("cancelado");
    const reloj = setTimeout(() => terminar("plazo"), opciones.plazoMs);
    opciones.senal?.addEventListener("abort", alCancelar, { once: true });

    hijo.stdout.on("data", (trozo: Buffer) => {
      bytesSalida += trozo.length;
      if (bytesSalida > maximoSalida) terminar("demasiado-grande");
      else if (motivo === null) trozos.push(trozo);
    });
    hijo.stderr.on("data", (trozo: Buffer) => {
      bytesError += trozo.length;
    });
    const cerrar = (resultado: ResultadoDelLanzador): void => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(reloj);
      clearTimeout(matar);
      opciones.senal?.removeEventListener("abort", alCancelar);
      resolver(resultado);
    };
    hijo.stdin.on("error", () => undefined);
    hijo.on("error", () => {
      if (hijo.pid === undefined) cerrar({ tipo: "no-lanzado" });
    });
    hijo.on("close", (codigo) => {
      if (motivo !== null) senalarGrupo(hijo.pid, "SIGKILL");
      if (motivo !== null) cerrar({ tipo: motivo });
      else cerrar({ tipo: "terminado", codigo, salida: Buffer.concat(trozos).toString("utf8"), bytesError });
    });
    hijo.stdin.end(opciones.entrada);
  });
}
