import { test } from "node:test";
import assert from "node:assert/strict";
import { ErrorDeEntorno, entornoParaClaude } from "../src/entorno-claude.js";

const BASE = {
  PATH: "/usr/local/bin:/usr/bin",
  HOME: "/home/agente",
  LANG: "C.UTF-8",
  CLAUDE_CONFIG_DIR: "/datos/claude",
  DISABLE_AUTOUPDATER: "1",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  GIT_TERMINAL_PROMPT: "0",
  CLAUDE_CODE_OAUTH_TOKEN: "token-de-prueba",
};

test("pasa solo la lista blanca y la credencial", () => {
  assert.deepEqual(entornoParaClaude(BASE), BASE);
});

test("no pasa secretos, configuración de Railway ni variables que cambian Node, git o la red", () => {
  const entorno = entornoParaClaude({
    ...BASE,
    CLAVE_PUBLICA_WEB: "x",
    SECRETO_AGENTE: "x",
    GITHUB_TOKEN_LECTURA: "x",
    RAILWAY_SERVICE_NAME: "trantor",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "credential.helper",
    NODE_OPTIONS: "--require /tmp/x.js",
    ANTHROPIC_BASE_URL: "https://otro",
    HTTPS_PROXY: "http://otro",
    DESCONOCIDA: "x",
  });
  assert.deepEqual(entorno, BASE);
});

test("acepta la clave de API como credencial de respaldo", () => {
  const { CLAUDE_CODE_OAUTH_TOKEN: _, ...sinToken } = BASE;
  assert.equal(entornoParaClaude({ ...sinToken, ANTHROPIC_API_KEY: "clave" }).ANTHROPIC_API_KEY, "clave");
});

test("descarta las variables vacías", () => {
  assert.equal("LANG" in entornoParaClaude({ ...BASE, LANG: "" }), false);
});

test("no cambia el entorno que recibe", () => {
  const original = { ...BASE, SECRETO_AGENTE: "x" };
  entornoParaClaude(original);
  assert.equal(original.SECRETO_AGENTE, "x");
});

test("sin credencial o con las dos lanza un error que no enseña valores", () => {
  const { CLAUDE_CODE_OAUTH_TOKEN: _, ...sinToken } = BASE;
  assert.throws(() => entornoParaClaude(sinToken), ErrorDeEntorno);
  assert.throws(() => entornoParaClaude({ ...BASE, ANTHROPIC_API_KEY: "zqxw" }), (error: unknown) => {
    return error instanceof ErrorDeEntorno && !error.message.includes("zqxw") && !error.message.includes("token-de-prueba");
  });
});
