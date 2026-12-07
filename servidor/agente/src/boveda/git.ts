import { spawn } from "node:child_process";
import { cp, lstat, mkdir, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { entornoParaGit } from "./entorno-git.js";

export type ResultadoDeSincronizacion = "ff" | "fusion" | "conflicto" | "al-dia" | "sin-red" | "sin-token" | "no-permitida";
export type EstadoDeRecuperacion = "lista" | "no-permitida" | "fallida";
export type AvisoDeSincronizacion = "conflicto" | "sin-sincronizar";

export interface ResultadoDeGuardado {
  estado: "guardado" | "sin-cambios" | "fallido";
  archivos: string[];
  rechazados: number;
}

export interface OpcionesDeBoveda {
  raiz: string;
  urlOrigen: string;
  cuarentena: string;
  token?: string | null;
  necesitaToken?: boolean;
  protocolos?: string[];
  entorno?: Record<string, string | undefined>;
  ayudante?: string;
  ejecutable?: string;
  ahora?: () => number;
  plazoMs?: number;
  esperaEntreTraidasMs?: number;
}

export class ErrorDeGit extends Error {
  constructor(readonly categoria: "plazo" | "lanzamiento" | "salida") {
    super(`git falló: ${categoria}`);
  }
}

interface Ejecucion {
  codigo: number | null;
  salida: Buffer;
}

interface OpcionesDeEjecucion {
  conToken?: boolean;
  entrada?: string;
}

interface Cambio {
  estado: string;
  ruta: string;
  origen?: string;
}

export const RAMA = "giskard";
const AUTOR = ["-c", "user.name=Giskard", "-c", "user.email=giskard@trantor.invalid"];
const MENSAJE_FUSION = "giskard: fusiona master de casa";
const MENSAJE_RECUPERA = "giskard: recupera cambios sin guardar";
const REFERENCIAS_ORIGEN = "+refs/heads/*:refs/remotes/origin/*";
const SOBRANTES = ["commondir", "gitdir", "config.worktree", "objects/info/alternates", "objects/info/http-alternates", "info/grafts"];
const CLAVES_FIJAS: ReadonlySet<string> = new Set([
  "core.repositoryformatversion",
  "core.filemode",
  "core.bare",
  "core.logallrefupdates",
  "remote.origin.url",
  "remote.origin.fetch",
]);
const CLAVE_DE_RAMA = /^branch\..+\.(remote|merge)$/;
const MODOS_NORMALES: ReadonlySet<string> = new Set(["100644", "100755"]);
const ESTADOS_ACEPTABLES: ReadonlySet<string> = new Set(["A", "M", "T"]);
const NOMBRES_PROTEGIDOS: ReadonlySet<string> = new Set(["claude.md", "claude.local.md", "agents.md", ".claude", ".obsidian"]);
const CARPETA_MEMORIA = "03 resources/memoria/";
const MAXIMO_ARCHIVOS = 50;
const MAXIMO_BYTES = 1024 * 1024;
const MAXIMO_SALIDA = 16 * 1024 * 1024;
const PLAZO_MS = 15_000;
const ESPERA_ENTRE_TRAIDAS_MS = 60_000;
const FALLIDO: ResultadoDeGuardado = { estado: "fallido", archivos: [], rechazados: 0 };

export function rutaProtegida(ruta: string): boolean {
  const minusculas = ruta.toLowerCase();
  if (minusculas.includes("�") || minusculas.startsWith(CARPETA_MEMORIA)) return true;
  return minusculas.split("/").some((parte) => NOMBRES_PROTEGIDOS.has(parte) || parte.startsWith(".git"));
}

export function avisoDeSincronizacion(resultado: ResultadoDeSincronizacion): AvisoDeSincronizacion | null {
  if (resultado === "conflicto") return "conflicto";
  if (resultado === "sin-red" || resultado === "sin-token" || resultado === "no-permitida") return "sin-sincronizar";
  return null;
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await lstat(ruta);
    return true;
  } catch {
    return false;
  }
}

function partesNulas(salida: Buffer): string[] {
  const partes = salida.toString("utf8").split("\0");
  if (partes.at(-1) === "") partes.pop();
  return partes;
}

function analizarCambios(salida: Buffer): Cambio[] {
  const partes = partesNulas(salida);
  const cambios: Cambio[] = [];
  for (let indice = 0; indice < partes.length; ) {
    const estado = (partes[indice] ?? "").charAt(0);
    if (estado === "R" || estado === "C") {
      cambios.push({ estado, origen: partes[indice + 1] ?? "", ruta: partes[indice + 2] ?? "" });
      indice += 3;
    } else {
      cambios.push({ estado, ruta: partes[indice + 1] ?? "" });
      indice += 2;
    }
  }
  return cambios;
}

function sinRepetir(rutas: string[]): string[] {
  return [...new Set(rutas)];
}

export class BovedaGit {
  private readonly raiz: string;
  private readonly directorioGit: string;
  private readonly urlOrigen: string;
  private readonly cuarentena: string;
  private readonly token: string | null;
  private readonly necesitaToken: boolean;
  private readonly entorno: Record<string, string | undefined>;
  private readonly ayudante: string | undefined;
  private readonly ejecutable: string;
  private readonly ahora: () => number;
  private readonly plazoMs: number;
  private readonly esperaEntreTraidasMs: number;
  private readonly configuracionFija: string[];
  private ultimaTraida: number | null = null;
  private conflicto: string | null = null;

  constructor(opciones: OpcionesDeBoveda) {
    this.raiz = opciones.raiz;
    this.directorioGit = join(opciones.raiz, ".git");
    this.urlOrigen = opciones.urlOrigen;
    this.cuarentena = opciones.cuarentena;
    this.token = opciones.token ?? null;
    this.necesitaToken = opciones.necesitaToken ?? true;
    this.entorno = opciones.entorno ?? process.env;
    this.ayudante = opciones.ayudante;
    this.ejecutable = opciones.ejecutable ?? "git";
    this.ahora = opciones.ahora ?? Date.now;
    this.plazoMs = opciones.plazoMs ?? PLAZO_MS;
    this.esperaEntreTraidasMs = opciones.esperaEntreTraidasMs ?? ESPERA_ENTRE_TRAIDAS_MS;
    this.configuracionFija = [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "core.fsmonitor=false",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "gc.auto=0",
      "-c",
      "maintenance.auto=false",
      "-c",
      "protocol.allow=never",
      ...(opciones.protocolos ?? ["https"]).flatMap((protocolo) => ["-c", `protocol.${protocolo}.allow=always`]),
    ];
  }

  async recuperar(): Promise<EstadoDeRecuperacion> {
    try {
      if (!(await this.comprobarCopia())) return "no-permitida";
      await rm(join(this.directorioGit, "index.lock"), { force: true });
      if (await existe(join(this.directorioGit, "MERGE_HEAD"))) await this.ejecutar(["merge", "--abort"]);
      if ((await this.ramaActual()) !== RAMA) {
        const hayRama = (await this.ejecutar(["show-ref", "--verify", "--quiet", `refs/heads/${RAMA}`])).codigo === 0;
        const cambio = await this.ejecutar(hayRama ? ["switch", "--quiet", RAMA] : ["switch", "--quiet", "--no-track", "-c", RAMA]);
        if (cambio.codigo !== 0) return "fallida";
      }
      if (await this.hayCambios()) {
        const guardado = await this.guardarEnRama(() => MENSAJE_RECUPERA, "recupera");
        if (guardado.estado === "fallido") return "fallida";
      }
      return "lista";
    } catch {
      return "fallida";
    }
  }

  async sincronizar(): Promise<ResultadoDeSincronizacion> {
    try {
      if (!(await this.comprobarCopia()) || (await this.ramaActual()) !== RAMA) return "no-permitida";
      if (this.necesitaToken && this.token === null) return "sin-token";
      const momento = this.ahora();
      if (this.ultimaTraida === null || momento - this.ultimaTraida >= this.esperaEntreTraidasMs) {
        const traida = await this.ejecutar(["fetch", "--quiet", "origin"], { conToken: true });
        if (traida.codigo !== 0) return "sin-red";
        this.ultimaTraida = momento;
      }
      return await this.fusionar();
    } catch {
      return "sin-red";
    }
  }

  async guardarCambios(id: string): Promise<ResultadoDeGuardado> {
    try {
      if (!(await this.comprobarCopia()) || (await this.ramaActual()) !== RAMA) return FALLIDO;
      const corto = id.slice(0, 8);
      return await this.guardarEnRama((anadidos, modificados) => `giskard: turno ${corto} (+${anadidos} ~${modificados})`, corto);
    } catch {
      return FALLIDO;
    }
  }

  async comprobarCopia(): Promise<boolean> {
    try {
      if (!(await lstat(this.raiz)).isDirectory() || !(await lstat(this.directorioGit)).isDirectory()) return false;
      for (const sobrante of SOBRANTES) {
        if (await existe(join(this.directorioGit, sobrante))) return false;
      }
      if (!(await lstat(join(this.directorioGit, "HEAD"))).isFile()) return false;
    } catch {
      return false;
    }
    const lista = await this.ejecutar(["config", "--list", "--show-scope", "--name-only"]);
    if (lista.codigo !== 0) return false;
    for (const linea of lista.salida.toString("utf8").split("\n")) {
      if (linea === "") continue;
      const separador = linea.indexOf("\t");
      const ambito = linea.slice(0, separador);
      const clave = linea.slice(separador + 1);
      if (ambito !== "local" && ambito !== "worktree") continue;
      if (!CLAVES_FIJAS.has(clave) && !CLAVE_DE_RAMA.test(clave)) return false;
    }
    return (
      (await this.valores("remote.origin.fetch")) === REFERENCIAS_ORIGEN && (await this.valores("remote.origin.url")) === this.urlOrigen
    );
  }

  private async valores(clave: string): Promise<string | null> {
    const resultado = await this.ejecutar(["config", "--local", "--get-all", clave]);
    return resultado.codigo === 0 ? resultado.salida.toString("utf8").replace(/\n$/, "") : null;
  }

  private async ramaActual(): Promise<string | null> {
    const resultado = await this.ejecutar(["symbolic-ref", "--quiet", "--short", "HEAD"]);
    return resultado.codigo === 0 ? resultado.salida.toString("utf8").trim() : null;
  }

  private async hayCambios(): Promise<boolean> {
    const estado = await this.ejecutar(["status", "--porcelain", "-z", "--untracked-files=all"]);
    if (estado.codigo !== 0) throw new ErrorDeGit("salida");
    return estado.salida.length > 0;
  }

  private async revision(referencia: string): Promise<string | null> {
    const resultado = await this.ejecutar(["rev-parse", "--verify", "--quiet", `${referencia}^{commit}`]);
    return resultado.codigo === 0 ? resultado.salida.toString("utf8").trim() : null;
  }

  private async esAntecesora(antes: string, despues: string): Promise<boolean> {
    return (await this.ejecutar(["merge-base", "--is-ancestor", antes, despues])).codigo === 0;
  }

  private async fusionar(): Promise<ResultadoDeSincronizacion> {
    const remota = await this.revision("refs/remotes/origin/master");
    if (remota === null || (await this.esAntecesora(remota, "HEAD"))) return "al-dia";
    if (await this.esAntecesora("HEAD", remota)) {
      return (await this.ejecutar(["merge", "--quiet", "--ff-only", remota])).codigo === 0 ? "ff" : "conflicto";
    }
    if (this.conflicto === remota) return "conflicto";
    const fusion = await this.ejecutar([...AUTOR, "merge", "--quiet", "--no-ff", "--no-edit", "-m", MENSAJE_FUSION, remota]);
    if (fusion.codigo === 0) {
      this.conflicto = null;
      return "fusion";
    }
    if (await existe(join(this.directorioGit, "MERGE_HEAD"))) {
      await this.ejecutar(["merge", "--abort"]);
      this.conflicto = remota;
    }
    return "conflicto";
  }

  private async cambiosPreparados(): Promise<Cambio[]> {
    const diferencias = await this.ejecutar(["diff", "--cached", "--name-status", "-z", "--find-renames", "--no-ext-diff"]);
    if (diferencias.codigo !== 0) throw new ErrorDeGit("salida");
    return analizarCambios(diferencias.salida);
  }

  private async rechazables(cambios: Cambio[]): Promise<Set<Cambio>> {
    if (cambios.length > MAXIMO_ARCHIVOS) return new Set(cambios);
    const candidatos = cambios.filter((cambio) => ESTADOS_ACEPTABLES.has(cambio.estado) && !rutaProtegida(cambio.ruta));
    const modos = new Map<string, { modo: string; objeto: string }>();
    if (candidatos.length > 0) {
      const indice = await this.ejecutar(["ls-files", "--stage", "-z", "--", ...candidatos.map((cambio) => cambio.ruta)]);
      if (indice.codigo !== 0) throw new ErrorDeGit("salida");
      for (const entrada of partesNulas(indice.salida)) {
        const tabulador = entrada.indexOf("\t");
        const [modo = "", objeto = ""] = entrada.slice(0, tabulador).split(" ");
        modos.set(entrada.slice(tabulador + 1), { modo, objeto });
      }
    }
    const normales = candidatos.filter((cambio) => MODOS_NORMALES.has(modos.get(cambio.ruta)?.modo ?? ""));
    const tamanios = new Map<string, number>();
    if (normales.length > 0) {
      const objetos = normales.map((cambio) => modos.get(cambio.ruta)?.objeto ?? "");
      const consulta = await this.ejecutar(["cat-file", "--batch-check"], { entrada: `${objetos.join("\n")}\n` });
      if (consulta.codigo !== 0) throw new ErrorDeGit("salida");
      for (const linea of consulta.salida.toString("utf8").split("\n")) {
        const [objeto = "", tipo = "", tamanio = ""] = linea.split(" ");
        if (tipo === "blob" && /^\d+$/.test(tamanio)) tamanios.set(objeto, Number(tamanio));
      }
    }
    const aceptables = new Set(
      normales.filter((cambio) => {
        const tamanio = tamanios.get(modos.get(cambio.ruta)?.objeto ?? "");
        return tamanio !== undefined && tamanio <= MAXIMO_BYTES;
      }),
    );
    return new Set(cambios.filter((cambio) => !aceptables.has(cambio)));
  }

  private async guardarEnRama(mensaje: (anadidos: number, modificados: number) => string, etiqueta: string): Promise<ResultadoDeGuardado> {
    if ((await this.ejecutar(["add", "--all"])).codigo !== 0) return FALLIDO;
    const cambios = await this.cambiosPreparados();
    const rechazados = await this.rechazables(cambios);
    if (rechazados.size > 0 && !(await this.apartar([...rechazados], etiqueta))) {
      await this.ejecutar(["reset", "--quiet"]);
      return { ...FALLIDO, rechazados: rechazados.size };
    }
    const finales = rechazados.size > 0 ? await this.cambiosPreparados() : cambios;
    if (rechazados.size > 0 && (await this.rechazables(finales)).size > 0) {
      await this.ejecutar(["reset", "--quiet"]);
      return { ...FALLIDO, rechazados: rechazados.size };
    }
    if (finales.length === 0) return { estado: "sin-cambios", archivos: [], rechazados: rechazados.size };
    const anadidos = finales.filter((cambio) => cambio.estado === "A").length;
    const confirmacion = await this.ejecutar([...AUTOR, "commit", "--quiet", "--no-verify", "-m", mensaje(anadidos, finales.length - anadidos)]);
    if (confirmacion.codigo !== 0) return { ...FALLIDO, rechazados: rechazados.size };
    return { estado: "guardado", archivos: finales.map((cambio) => cambio.ruta), rechazados: rechazados.size };
  }

  private async apartar(rechazados: Cambio[], etiqueta: string): Promise<boolean> {
    const todas = sinRepetir(rechazados.flatMap((cambio) => (cambio.origen === undefined ? [cambio.ruta] : [cambio.origen, cambio.ruta])));
    if ((await this.ejecutar(["reset", "--quiet", "--pathspec-from-file=-", "--pathspec-file-nul"], { entrada: `${todas.join("\0")}\0` })).codigo !== 0) {
      return false;
    }
    const apartado = join(this.cuarentena, `${new Date(this.ahora()).toISOString().replace(/[:.]/g, "-")}-${etiqueta}`);
    await mkdir(apartado, { recursive: true, mode: 0o700 });
    const nuevas: string[] = [];
    const seguidas: string[] = [];
    for (const cambio of rechazados) {
      if (cambio.estado !== "D") await this.copiarACuarentena(cambio.ruta, apartado);
      if (cambio.estado === "A" || cambio.estado === "R" || cambio.estado === "C") nuevas.push(cambio.ruta);
      if (cambio.estado === "D" || cambio.estado === "M" || cambio.estado === "T" || cambio.estado === "U") seguidas.push(cambio.ruta);
      if (cambio.estado === "R" && cambio.origen !== undefined) seguidas.push(cambio.origen);
    }
    for (const ruta of nuevas) await this.quitar(ruta);
    if (seguidas.length === 0) return true;
    const restaurar = sinRepetir(seguidas);
    return (await this.ejecutar(["checkout", "--quiet", "HEAD", "--pathspec-from-file=-", "--pathspec-file-nul"], { entrada: `${restaurar.join("\0")}\0` })).codigo === 0;
  }

  private async copiarACuarentena(ruta: string, apartado: string): Promise<void> {
    const origen = join(this.raiz, ...ruta.split("/"));
    if (!(await existe(origen))) return;
    const destino = join(apartado, ...ruta.split("/"));
    await mkdir(dirname(destino), { recursive: true, mode: 0o700 });
    await cp(origen, destino, { recursive: true, dereference: false, verbatimSymlinks: true, force: false, errorOnExist: false });
  }

  private async quitar(ruta: string): Promise<void> {
    const partes = ruta.split("/");
    await rm(join(this.raiz, ...partes), { recursive: true, force: true });
    for (let largo = partes.length - 1; largo > 0; largo -= 1) {
      try {
        await rmdir(join(this.raiz, ...partes.slice(0, largo)));
      } catch {
        return;
      }
    }
  }

  private ejecutar(argumentos: string[], opciones: OpcionesDeEjecucion = {}): Promise<Ejecucion> {
    const entornoGit = entornoParaGit(this.entorno, {
      techo: dirname(this.raiz),
      token: opciones.conToken === true ? this.token : null,
      ...(this.ayudante === undefined ? {} : { ayudante: this.ayudante }),
    });
    const entorno = { ...entornoGit, GIT_DIR: this.directorioGit, GIT_WORK_TREE: this.raiz, GIT_LITERAL_PATHSPECS: "1" };
    return new Promise((resolver, rechazar) => {
      const hijo = spawn(this.ejecutable, [...this.configuracionFija, ...argumentos], {
        cwd: this.raiz,
        env: entorno,
        stdio: [opciones.entrada === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      });
      const trozos: Buffer[] = [];
      let total = 0;
      let terminado = false;
      const acabar = (accion: () => void): void => {
        if (terminado) return;
        terminado = true;
        clearTimeout(reloj);
        accion();
      };
      const reloj = setTimeout(() => {
        hijo.kill("SIGKILL");
        acabar(() => rechazar(new ErrorDeGit("plazo")));
      }, this.plazoMs);
      hijo.stdout?.on("data", (trozo: Buffer) => {
        total += trozo.length;
        if (total > MAXIMO_SALIDA) {
          hijo.kill("SIGKILL");
          acabar(() => rechazar(new ErrorDeGit("salida")));
        } else {
          trozos.push(trozo);
        }
      });
      hijo.stderr?.resume();
      hijo.on("error", () => acabar(() => rechazar(new ErrorDeGit("lanzamiento"))));
      hijo.on("close", (codigo) => acabar(() => resolver({ codigo, salida: Buffer.concat(trozos) })));
      if (opciones.entrada !== undefined && hijo.stdin !== null) {
        hijo.stdin.on("error", () => undefined);
        hijo.stdin.end(opciones.entrada);
      }
    });
  }
}
