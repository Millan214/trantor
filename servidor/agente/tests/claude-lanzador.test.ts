import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARGUMENTOS_DE_CLAUDE, lanzarClaude } from "../src/claude/lanzador.js";
import type { OpcionesDelLanzador } from "../src/claude/lanzador.js";
import { INSTRUCCIONES } from "../src/claude/instrucciones.js";

const FALSO = `#!/bin/sh
printf '%s\\n' "$@" > "$REGISTRO/argumentos"
pwd > "$REGISTRO/carpeta"
env | sort > "$REGISTRO/entorno"
cat > "$REGISTRO/entrada"
case "$MODO" in
  ok) printf '{"type":"result","subtype":"success","is_error":false,"result":"hecho","num_turns":2,"total_cost_usd":0.01}' ;;
  huerfano) sleep 30 </dev/null >/dev/null 2>&1 & echo $! > "$REGISTRO/nieto"; printf '{"type":"result","subtype":"success","is_error":false,"result":"hecho"}' ;;
  lento) sleep 30 & echo $! > "$REGISTRO/nieto"; wait ;;
  terco) trap '' TERM; sleep 30 & echo $! > "$REGISTRO/nieto"; while :; do wait; done ;;
  grande) head -c 300000 /dev/zero | tr '\\0' x ;;
  error) echo '{"type":"result","is_error":true}'; exit 1 ;;
esac
`;

let base: string;
let falso: string;
let contador = 0;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor lanzador "));
  falso = join(base, "claude falso.sh");
  await writeFile(falso, FALSO, { mode: 0o755 });
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

async function preparar(modo: string, cambios: Partial<OpcionesDelLanzador> = {}): Promise<{ registro: string; opciones: OpcionesDelLanzador }> {
  contador += 1;
  const registro = join(base, `registro ${contador}`);
  const carpeta = join(base, `boveda ${contador}`);
  await mkdir(registro);
  await mkdir(carpeta);
  return {
    registro,
    opciones: {
      ejecutable: falso,
      argumentos: ARGUMENTOS_DE_CLAUDE,
      cwd: carpeta,
      entorno: { PATH: process.env.PATH ?? "/usr/bin:/bin", REGISTRO: registro, MODO: modo },
      entrada: "hola, Giskard",
      plazoMs: 5_000,
      graciaMs: 300,
      ...cambios,
    },
  };
}

function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function esperar(condicion: () => Promise<boolean>, plazoMs = 3_000): Promise<boolean> {
  const limite = Date.now() + plazoMs;
  while (Date.now() < limite) {
    if (await condicion()) return true;
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
  return false;
}

async function nieto(registro: string): Promise<number> {
  await esperar(async () => (await readFile(join(registro, "nieto"), "utf8").catch(() => "")).trim() !== "");
  return Number((await readFile(join(registro, "nieto"), "utf8")).trim());
}

test("los argumentos fijos de claude", () => {
  assert.deepEqual(ARGUMENTOS_DE_CLAUDE, [
    "-p",
    "--output-format",
    "json",
    "--max-turns",
    "8",
    "--model",
    "sonnet",
    "--append-system-prompt",
    INSTRUCCIONES,
    "--tools",
    "Read,Glob,Grep,Edit,Write",
    "--strict-mcp-config",
    "--no-session-persistence",
  ]);
});

test("lanza con los argumentos, la carpeta y solo el entorno dado, y pasa la entrada por stdin", async () => {
  const { registro, opciones } = await preparar("ok");
  const resultado = await lanzarClaude(opciones);
  assert.equal(resultado.tipo, "terminado");
  assert.ok(resultado.tipo === "terminado" && resultado.salida.includes('"result":"hecho"'));
  assert.equal(await readFile(join(registro, "argumentos"), "utf8"), `${ARGUMENTOS_DE_CLAUDE.join("\n")}\n`);
  assert.equal((await readFile(join(registro, "carpeta"), "utf8")).trim(), opciones.cwd);
  assert.equal(await readFile(join(registro, "entrada"), "utf8"), "hola, Giskard");
  const nombres = (await readFile(join(registro, "entorno"), "utf8"))
    .split("\n")
    .map((linea) => linea.split("=")[0])
    .filter((nombre) => nombre !== "" && nombre !== "PWD" && nombre !== "SHLVL" && nombre !== "_");
  assert.deepEqual(nombres.sort(), ["MODO", "PATH", "REGISTRO"]);
});

test("al pasar el plazo mata al grupo entero", async () => {
  const { registro, opciones } = await preparar("lento", { plazoMs: 300 });
  const inicio = Date.now();
  const resultado = lanzarClaude(opciones);
  const pid = await nieto(registro);
  assert.deepEqual(await resultado, { tipo: "plazo" });
  assert.ok(Date.now() - inicio < 3_000);
  assert.equal(await esperar(async () => !vivo(pid)), true);
});

test("si no atiende SIGTERM, lo mata con SIGKILL tras la gracia", async () => {
  const { registro, opciones } = await preparar("terco", { plazoMs: 300, graciaMs: 300 });
  const resultado = lanzarClaude(opciones);
  const pid = await nieto(registro);
  assert.deepEqual(await resultado, { tipo: "plazo" });
  assert.equal(await esperar(async () => !vivo(pid)), true);
});

test("la cancelación mata al grupo", async () => {
  const controlador = new AbortController();
  const { registro, opciones } = await preparar("lento", { senal: controlador.signal });
  const resultado = lanzarClaude(opciones);
  const pid = await nieto(registro);
  controlador.abort();
  assert.deepEqual(await resultado, { tipo: "cancelado" });
  assert.equal(await esperar(async () => !vivo(pid)), true);
});

test("al terminar bien, no deja vivo ningún proceso de su grupo", async () => {
  const { registro, opciones } = await preparar("huerfano");
  const resultado = await lanzarClaude(opciones);
  assert.equal(resultado.tipo, "terminado");
  const pid = await nieto(registro);
  assert.equal(await esperar(async () => !vivo(pid)), true);
});

test("cancelado antes de empezar no lanza nada", async () => {
  const controlador = new AbortController();
  controlador.abort();
  const { registro, opciones } = await preparar("ok", { senal: controlador.signal });
  assert.deepEqual(await lanzarClaude(opciones), { tipo: "cancelado" });
  assert.equal(await readFile(join(registro, "argumentos"), "utf8").catch(() => null), null);
});

test("una salida de más de 256 KiB se corta", async () => {
  const { opciones } = await preparar("grande");
  assert.deepEqual(await lanzarClaude(opciones), { tipo: "demasiado-grande" });
});

test("un código de salida distinto de cero no impide leer la salida", async () => {
  const { opciones } = await preparar("error");
  const resultado = await lanzarClaude(opciones);
  assert.equal(resultado.tipo, "terminado");
  assert.ok(resultado.tipo === "terminado" && resultado.codigo === 1 && resultado.salida.includes('"is_error":true'));
});

test("si el ejecutable no existe, no se lanza", async () => {
  const { opciones } = await preparar("ok", { ejecutable: join(base, "no-existe") });
  assert.deepEqual(await lanzarClaude(opciones), { tipo: "no-lanzado" });
});
