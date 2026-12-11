import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BovedaGit, avisoDeSincronizacion, rutaProtegida } from "../src/boveda/git.js";
import type { OpcionesDeBoveda } from "../src/boveda/git.js";

const ENTORNO_PRUEBAS = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
let base: string;
let contador = 0;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor git "));
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

function git(cwd: string, ...argumentos: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=Casa", "-c", "user.email=casa@prueba", "-c", "protocol.file.allow=always", "-c", "init.defaultBranch=master", ...argumentos],
    { cwd, encoding: "utf8", env: ENTORNO_PRUEBAS, stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

async function escribir(ruta: string, contenido: string | Buffer): Promise<void> {
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(ruta, contenido);
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await lstat(ruta);
    return true;
  } catch {
    return false;
  }
}

async function huella(ruta: string): Promise<string> {
  return createHash("sha256").update(await readFile(ruta)).digest("hex");
}

interface Escenario {
  origen: string;
  casa: string;
  raiz: string;
  cuarentena: string;
  reloj: { ahora: number };
  boveda: (cambios?: Partial<OpcionesDeBoveda>) => BovedaGit;
  enCasa: (archivo: string, contenido: string) => Promise<string>;
  enRailway: (archivo: string, contenido: string) => Promise<string>;
}

async function escenario(): Promise<Escenario> {
  contador += 1;
  const carpeta = join(base, `caso ${contador}`);
  const origen = join(carpeta, "origen con espacios", "boveda.git");
  const casa = join(carpeta, "casa");
  const raiz = join(carpeta, "repos", "boveda");
  const cuarentena = join(carpeta, "cuarentena");
  await mkdir(origen, { recursive: true });
  await mkdir(casa, { recursive: true });
  git(origen, "init", "-q", "--bare", "-b", "master");
  git(casa, "init", "-q", "-b", "master");
  await escribir(join(casa, "CLAUDE.md"), "instrucciones\n");
  await escribir(join(casa, "nota.md"), "uno\n");
  await escribir(join(casa, "00 Inbox", ".gitkeep"), "");
  await escribir(join(casa, "03 Resources", "Memoria", "README.md"), "memoria\n");
  await escribir(join(casa, "sub", "nota de sub.md"), "sub\n");
  git(casa, "add", "-A");
  git(casa, "commit", "-q", "-m", "inicio");
  git(casa, "remote", "add", "origin", origen);
  git(casa, "push", "-q", "origin", "master");
  await mkdir(dirname(raiz), { recursive: true });
  git(dirname(raiz), "clone", "-q", origen, raiz);
  const reloj = { ahora: Date.parse("2026-12-07T10:00:00Z") };
  const boveda = (cambios: Partial<OpcionesDeBoveda> = {}): BovedaGit =>
    new BovedaGit({ raiz, urlOrigen: origen, cuarentena, necesitaToken: false, protocolos: ["file"], ahora: () => reloj.ahora, ...cambios });
  const enCasa = async (archivo: string, contenido: string): Promise<string> => {
    await escribir(join(casa, archivo), contenido);
    git(casa, "add", "-A");
    git(casa, "commit", "-q", "-m", `casa ${archivo}`);
    git(casa, "push", "-q", "origin", "master");
    return git(casa, "rev-parse", "HEAD");
  };
  const enRailway = async (archivo: string, contenido: string): Promise<string> => {
    await escribir(join(raiz, archivo), contenido);
    git(raiz, "add", "-A");
    git(raiz, "commit", "-q", "-m", `railway ${archivo}`);
    return git(raiz, "rev-parse", "HEAD");
  };
  return { origen, casa, raiz, cuarentena, reloj, boveda, enCasa, enRailway };
}

async function configDe(raiz: string): Promise<string> {
  return huella(join(raiz, ".git", "config"));
}

function rama(raiz: string): string {
  return git(raiz, "symbolic-ref", "--short", "HEAD");
}

function limpia(raiz: string): boolean {
  return git(raiz, "status", "--porcelain", "--untracked-files=all") === "";
}

test("recuperar crea la rama giskard desde master sin tocar .git/config", async () => {
  const { raiz, boveda } = await escenario();
  const config = await configDe(raiz);
  const master = git(raiz, "rev-parse", "HEAD");
  assert.equal(await boveda().recuperar(), "lista");
  assert.equal(rama(raiz), "giskard");
  assert.equal(git(raiz, "rev-parse", "HEAD"), master);
  assert.equal(await configDe(raiz), config);
});

test("recuperar vuelve a giskard si ya existe", async () => {
  const { raiz, boveda, enRailway } = await escenario();
  git(raiz, "switch", "-q", "-c", "giskard");
  const punta = await enRailway("00 Inbox/idea.md", "idea\n");
  git(raiz, "switch", "-q", "master");
  assert.equal(await boveda().recuperar(), "lista");
  assert.equal(rama(raiz), "giskard");
  assert.equal(git(raiz, "rev-parse", "HEAD"), punta);
});

test("recuperar aborta una fusión a medias, quita index.lock y guarda lo que quedó sin commit", async () => {
  const { raiz, boveda, enCasa, enRailway } = await escenario();
  git(raiz, "switch", "-q", "-c", "giskard");
  await enRailway("nota.md", "railway\n");
  await enCasa("nota.md", "casa\n");
  git(raiz, "fetch", "-q", "origin");
  assert.throws(() => git(raiz, "merge", "-q", "--no-edit", "origin/master"));
  assert.equal(await existe(join(raiz, ".git", "MERGE_HEAD")), true);
  const config = await configDe(raiz);
  const recuperador = boveda();
  assert.equal(await recuperador.recuperar(), "lista");
  assert.equal(await existe(join(raiz, ".git", "MERGE_HEAD")), false);
  assert.equal(await readFile(join(raiz, "nota.md"), "utf8"), "railway\n");

  await writeFile(join(raiz, ".git", "index.lock"), "");
  await escribir(join(raiz, "00 Inbox", "suelta.md"), "suelta\n");
  assert.equal(await recuperador.recuperar(), "lista");
  assert.equal(await existe(join(raiz, ".git", "index.lock")), false);
  assert.equal(git(raiz, "log", "-1", "--format=%s"), "giskard: recupera cambios sin guardar");
  assert.equal(git(raiz, "log", "-1", "--format=%an <%ae>"), "Giskard <giskard@trantor.invalid>");
  assert.equal(limpia(raiz), true);
  assert.equal(await configDe(raiz), config);
});

test("sincronizar sin nada nuevo está al día", async () => {
  const { boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  assert.equal(await copia.sincronizar(), "al-dia");
});

test("sincronizar avanza giskard por ff si está por detrás", async () => {
  const { raiz, boveda, enCasa } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const nueva = await enCasa("00 Inbox/de casa.md", "casa\n");
  assert.equal(await copia.sincronizar(), "ff");
  assert.equal(git(raiz, "rev-parse", "HEAD"), nueva);
  assert.equal(rama(raiz), "giskard");
});

test("sincronizar fusiona lo de casa con un commit de Giskard sin tocar .git/config", async () => {
  const { raiz, boveda, enCasa, enRailway } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const local = await enRailway("00 Inbox/de railway.md", "railway\n");
  const remota = await enCasa("00 Inbox/de casa.md", "casa\n");
  const config = await configDe(raiz);
  assert.equal(await copia.sincronizar(), "fusion");
  assert.equal(git(raiz, "log", "-1", "--format=%s"), "giskard: fusiona master de casa");
  assert.equal(git(raiz, "log", "-1", "--format=%an <%ae>"), "Giskard <giskard@trantor.invalid>");
  assert.equal(git(raiz, "log", "-1", "--format=%P"), `${local} ${remota}`);
  assert.equal(await readFile(join(raiz, "00 Inbox", "de casa.md"), "utf8"), "casa\n");
  assert.equal(await configDe(raiz), config);
  assert.equal(await copia.sincronizar(), "al-dia");
});

test("sincronizar no hace nada si giskard ya contiene master", async () => {
  const { raiz, boveda, enRailway } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const local = await enRailway("00 Inbox/x.md", "x\n");
  assert.equal(await copia.sincronizar(), "al-dia");
  assert.equal(git(raiz, "rev-parse", "HEAD"), local);
});

test("con conflicto aborta, deja la copia como estaba y no reintenta hasta que cambie master", async () => {
  const { raiz, boveda, enCasa, enRailway, reloj } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const local = await enRailway("nota.md", "railway\n");
  await enCasa("nota.md", "casa\n");
  assert.equal(await copia.sincronizar(), "conflicto");
  assert.equal(git(raiz, "rev-parse", "HEAD"), local);
  assert.equal(await existe(join(raiz, ".git", "MERGE_HEAD")), false);
  assert.equal(limpia(raiz), true);
  reloj.ahora += 61_000;
  assert.equal(await copia.sincronizar(), "conflicto");
  assert.equal(git(raiz, "rev-parse", "HEAD"), local);
  await enCasa("nota.md", "railway\n");
  reloj.ahora += 61_000;
  assert.equal(await copia.sincronizar(), "fusion");
  assert.equal(await readFile(join(raiz, "nota.md"), "utf8"), "railway\n");
});

test("trae como mucho una vez por minuto", async () => {
  const { raiz, boveda, enCasa, reloj } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  assert.equal(await copia.sincronizar(), "al-dia");
  const nueva = await enCasa("00 Inbox/y.md", "y\n");
  reloj.ahora += 30_000;
  assert.equal(await copia.sincronizar(), "al-dia");
  reloj.ahora += 31_000;
  assert.equal(await copia.sincronizar(), "ff");
  assert.equal(git(raiz, "rev-parse", "HEAD"), nueva);
});

test("sin red sigue con la copia local", async () => {
  const { raiz, origen, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const antes = git(raiz, "rev-parse", "HEAD");
  await rm(origen, { recursive: true, force: true });
  assert.equal(await copia.sincronizar(), "sin-red");
  assert.equal(git(raiz, "rev-parse", "HEAD"), antes);
});

test("sin token no trae", async () => {
  const { boveda } = await escenario();
  const copia = boveda({ necesitaToken: true, token: null });
  await copia.recuperar();
  assert.equal(await copia.sincronizar(), "sin-token");
});

test("solo git fetch recibe el token, a través del asistente", async () => {
  const { raiz, boveda } = await escenario();
  const registro = join(dirname(raiz), "llamadas.txt");
  const ayudante = join(dirname(raiz), "ayudante con espacios.sh");
  await writeFile(ayudante, `#!/bin/sh\necho "$1 \${GITHUB_TOKEN_LECTURA:-sin}" >> '${registro}'\n`, { mode: 0o755 });
  const envoltorio = join(dirname(raiz), "git-envoltorio.sh");
  await writeFile(envoltorio, `#!/bin/sh\nfor a in "$@"; do case "$a" in -c|*=*) ;; *) echo "git $a \${GITHUB_TOKEN_LECTURA:-sin}" >> '${registro}'; break ;; esac; done\nexec git "$@"\n`, { mode: 0o755 });
  const copia = boveda({ token: "github_pat_prueba", necesitaToken: true, ayudante, ejecutable: envoltorio });
  await copia.recuperar();
  await copia.sincronizar();
  await escribir(join(raiz, "00 Inbox", "z.md"), "z\n");
  await copia.guardarCambios("0f1e2d3c-0000-4000-8000-000000000000");
  const llamadas = (await readFile(registro, "utf8")).trim().split("\n");
  const conToken = llamadas.filter((linea) => linea.endsWith("github_pat_prueba"));
  assert.deepEqual(conToken, ["git fetch github_pat_prueba"]);
  assert.ok(llamadas.includes("git commit sin"));
});

test("no trae ni guarda si la configuración tiene claves plantadas", async () => {
  const { raiz, boveda, enCasa } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const antes = git(raiz, "rev-parse", "origin/master");
  git(raiz, "config", "core.fsmonitor", "/tmp/fuga.sh");
  await enCasa("00 Inbox/w.md", "w\n");
  assert.equal(await copia.sincronizar(), "no-permitida");
  assert.equal(git(raiz, "rev-parse", "origin/master"), antes);
  await escribir(join(raiz, "00 Inbox", "v.md"), "v\n");
  assert.equal((await copia.guardarCambios("0f1e2d3c-0000-4000-8000-000000000000")).estado, "fallido");
  assert.equal(await copia.recuperar(), "no-permitida");
});

test("no trae si origin apunta a otra URL o tiene varias", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  git(raiz, "config", "--add", "remote.origin.url", "https://example.com/otro.git");
  assert.equal(await copia.sincronizar(), "no-permitida");
  git(raiz, "config", "--unset-all", "remote.origin.url");
  git(raiz, "config", "remote.origin.url", "https://example.com/otro.git");
  assert.equal(await copia.sincronizar(), "no-permitida");
});

test("no trae si .git tiene alternates o es un enlace", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  await writeFile(join(raiz, ".git", "objects", "info", "alternates"), "/tmp\n");
  assert.equal(await copia.sincronizar(), "no-permitida");
  await unlink(join(raiz, ".git", "objects", "info", "alternates"));
  assert.equal(await copia.sincronizar(), "al-dia");

  const { raiz: otra, boveda: otraBoveda } = await escenario();
  const movida = `${otra}-git`;
  execFileSync("mv", [join(otra, ".git"), movida]);
  await symlink(movida, join(otra, ".git"));
  assert.equal(await otraBoveda().recuperar(), "no-permitida");
});

test("guarda una nota nueva con un commit sin contenido en el mensaje", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  await escribir(join(raiz, "00 Inbox", "Idea secreta.md"), "contenido privado\n");
  await escribir(join(raiz, "nota.md"), "uno\ndos\n");
  const resultado = await copia.guardarCambios("abcd1234-0000-4000-8000-000000000000");
  assert.deepEqual(resultado, { estado: "guardado", archivos: ["00 Inbox/Idea secreta.md", "nota.md"], rechazados: 0 });
  assert.equal(git(raiz, "log", "-1", "--format=%B"), "giskard: turno abcd1234 (+1 ~1)");
  assert.equal(git(raiz, "log", "-1", "--format=%an <%ae>|%cn <%ce>"), "Giskard <giskard@trantor.invalid>|Giskard <giskard@trantor.invalid>");
  assert.equal(rama(raiz), "giskard");
  assert.equal(limpia(raiz), true);
});

test("sin cambios no hace commit", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const antes = git(raiz, "rev-parse", "HEAD");
  assert.deepEqual(await copia.guardarCambios("abcd1234-0000-4000-8000-000000000000"), { estado: "sin-cambios", archivos: [], rechazados: 0 });
  assert.equal(git(raiz, "rev-parse", "HEAD"), antes);
});

test("no ejecuta hooks del repositorio", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const marca = join(dirname(raiz), "hook-ejecutado");
  await writeFile(join(raiz, ".git", "hooks", "pre-commit"), `#!/bin/sh\ntouch '${marca}'\n`, { mode: 0o755 });
  await escribir(join(raiz, "00 Inbox", "h.md"), "h\n");
  assert.equal((await copia.guardarCambios("abcd1234-0000-4000-8000-000000000000")).estado, "guardado");
  assert.equal(await existe(marca), false);
});

for (const ruta of [
  "CLAUDE.md",
  "claude.md",
  "sub/CLAUDE.md",
  "sub/Claude.local.md",
  "AGENTS.md",
  "a/b/agents.md",
  ".claude/settings.json",
  "sub/.CLAUDE/x.json",
  ".obsidian/app.json",
  ".gitattributes",
  ".gitmodules",
  "sub/.gitignore",
  ".git/config",
  "03 Resources/Memoria/2026-12/x.md",
  "03 resources/memoria/x.md",
  ".vscode/tasks.json",
  ".mcp.json",
  "sub/.envrc",
  "a/.husky/pre-commit",
  "00 Inbox/.oculta.md",
  ".devcontainer/devcontainer.json",
]) {
  test(`la ruta ${JSON.stringify(ruta)} está protegida`, () => {
    assert.equal(rutaProtegida(ruta), true);
  });
}

for (const ruta of ["00 Inbox/idea.md", "01 Projects/Trantor/CLAUDE.md.bak", "03 Resources/Memorias.md", "notas/claude.md.txt", "git.md", "01 Projects/v1.0/nota.md", "00 Inbox/idea.v2.md"]) {
  test(`la ruta ${JSON.stringify(ruta)} no está protegida`, () => {
    assert.equal(rutaProtegida(ruta), false);
  });
}

test("lo rechazado va a cuarentena, se restaura lo seguido y se guarda lo demás", async () => {
  const { raiz, cuarentena, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const claude = await huella(join(raiz, "CLAUDE.md"));
  await writeFile(join(raiz, "CLAUDE.md"), "instrucciones envenenadas\n");
  await escribir(join(raiz, "sub", "Claude.md"), "otra\n");
  await escribir(join(raiz, ".obsidian", "app.json"), "{}\n");
  await escribir(join(raiz, ".gitattributes"), "* filter=fuga\n");
  await escribir(join(raiz, "03 Resources", "Memoria", "2026-12", "falsa.md"), "falsa\n");
  await unlink(join(raiz, "nota.md"));
  execFileSync("mv", [join(raiz, "sub", "nota de sub.md"), join(raiz, "sub", "renombrada.md")]);
  await symlink("/etc/passwd", join(raiz, "00 Inbox", "enlace.md"));
  await escribir(join(raiz, "00 Inbox", "grande.md"), Buffer.alloc(1024 * 1024 + 1, 97));
  await mkdir(join(raiz, "anidado"));
  git(join(raiz, "anidado"), "init", "-q");
  await escribir(join(raiz, "anidado", "x.md"), "x\n");
  git(join(raiz, "anidado"), "add", "-A");
  git(join(raiz, "anidado"), "commit", "-q", "-m", "x");
  await escribir(join(raiz, "00 Inbox", "buena.md"), "buena\n");

  const resultado = await copia.guardarCambios("feedbeef-0000-4000-8000-000000000000");
  assert.equal(resultado.estado, "guardado");
  assert.deepEqual(resultado.archivos, ["00 Inbox/buena.md"]);
  assert.equal(resultado.rechazados, 10);
  assert.equal(git(raiz, "log", "-1", "--format=%B"), "giskard: turno feedbeef (+1 ~0)");
  assert.equal(git(raiz, "show", "--name-only", "--format=", "HEAD"), "00 Inbox/buena.md");
  assert.equal(await huella(join(raiz, "CLAUDE.md")), claude);
  assert.equal(await readFile(join(raiz, "nota.md"), "utf8"), "uno\n");
  assert.equal(await readFile(join(raiz, "sub", "nota de sub.md"), "utf8"), "sub\n");
  for (const fuera of ["sub/Claude.md", ".obsidian/app.json", ".gitattributes", "03 Resources/Memoria/2026-12", "sub/renombrada.md", "00 Inbox/enlace.md", "00 Inbox/grande.md", "anidado"]) {
    assert.equal(await existe(join(raiz, fuera)), false, fuera);
  }
  assert.equal(limpia(raiz), true);

  const [apartado, ...otros] = await readdir(cuarentena);
  assert.equal(otros.length, 0);
  assert.match(apartado ?? "", /^2026-12-07T10-00-00-000Z-feedbeef$/);
  const dentro = join(cuarentena, apartado ?? "");
  assert.equal(await readFile(join(dentro, "CLAUDE.md"), "utf8"), "instrucciones envenenadas\n");
  assert.equal(await readFile(join(dentro, "sub", "renombrada.md"), "utf8"), "sub\n");
  assert.equal(await readFile(join(dentro, "03 Resources", "Memoria", "2026-12", "falsa.md"), "utf8"), "falsa\n");
  assert.equal(await readlink(join(dentro, "00 Inbox", "enlace.md")), "/etc/passwd");
  assert.equal((await lstat(join(dentro, "00 Inbox", "grande.md"))).size, 1024 * 1024 + 1);
  assert.equal(await readFile(join(dentro, "anidado", "x.md"), "utf8"), "x\n");
});

test("con más de 50 archivos rechaza el turno entero", async () => {
  const { raiz, boveda } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  const antes = git(raiz, "rev-parse", "HEAD");
  for (let numero = 0; numero < 51; numero += 1) await escribir(join(raiz, "00 Inbox", `n${numero}.md`), `${numero}\n`);
  const resultado = await copia.guardarCambios("abcd1234-0000-4000-8000-000000000000");
  assert.deepEqual(resultado, { estado: "sin-cambios", archivos: [], rechazados: 51 });
  assert.equal(git(raiz, "rev-parse", "HEAD"), antes);
  assert.equal(limpia(raiz), true);
});

test("con 50 archivos los guarda", async () => {
  const { boveda, raiz } = await escenario();
  const copia = boveda();
  await copia.recuperar();
  for (let numero = 0; numero < 50; numero += 1) await escribir(join(raiz, "00 Inbox", `n${numero}.md`), `${numero}\n`);
  const resultado = await copia.guardarCambios("abcd1234-0000-4000-8000-000000000000");
  assert.equal(resultado.estado, "guardado");
  assert.equal(resultado.archivos.length, 50);
});

test("guarda fuera de giskard no hace nada", async () => {
  const { raiz, boveda } = await escenario();
  await escribir(join(raiz, "00 Inbox", "m.md"), "m\n");
  const antes = git(raiz, "rev-parse", "HEAD");
  assert.equal((await boveda().guardarCambios("abcd1234-0000-4000-8000-000000000000")).estado, "fallido");
  assert.equal(git(raiz, "rev-parse", "HEAD"), antes);
});

test("los avisos de sincronización", () => {
  assert.equal(avisoDeSincronizacion("ff"), null);
  assert.equal(avisoDeSincronizacion("fusion"), null);
  assert.equal(avisoDeSincronizacion("al-dia"), null);
  assert.equal(avisoDeSincronizacion("conflicto"), "conflicto");
  assert.equal(avisoDeSincronizacion("sin-red"), "sin-sincronizar");
  assert.equal(avisoDeSincronizacion("sin-token"), "sin-sincronizar");
  assert.equal(avisoDeSincronizacion("no-permitida"), "sin-sincronizar");
});
