import { test } from "node:test";
import assert from "node:assert/strict";
import { AYUDANTE_DE_CREDENCIALES, entornoParaGit } from "../src/boveda/entorno-git.js";

const BASE = {
  PATH: "/usr/local/bin:/usr/bin",
  HOME: "/home/agente",
  LANG: "C.UTF-8",
};
const FIJAS = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CEILING_DIRECTORIES: "/datos/repos",
};

test("sin token pasa solo la lista blanca y el aislamiento de git", () => {
  assert.deepEqual(entornoParaGit(BASE, { techo: "/datos/repos" }), { ...BASE, ...FIJAS });
});

test("no pasa credenciales, configuración de git ni variables que cambian la red o Node", () => {
  const entorno = entornoParaGit(
    {
      ...BASE,
      CLAUDE_CODE_OAUTH_TOKEN: "x",
      ANTHROPIC_API_KEY: "x",
      GITHUB_TOKEN_LECTURA: "github_pat_x",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.fsmonitor",
      GIT_CONFIG_VALUE_0: "/tmp/x",
      GIT_DIR: "/otro",
      GIT_SSH_COMMAND: "x",
      HTTPS_PROXY: "http://otro",
      NODE_OPTIONS: "--require x",
      DESCONOCIDA: "x",
    },
    { techo: "/datos/repos" },
  );
  assert.deepEqual(entorno, { ...BASE, ...FIJAS });
});

test("con token añade el asistente de credenciales y el token", () => {
  const entorno = entornoParaGit(BASE, { techo: "/datos/repos", token: "github_pat_abc" });
  assert.deepEqual(entorno, {
    ...BASE,
    ...FIJAS,
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "credential.helper",
    GIT_CONFIG_VALUE_0: "",
    GIT_CONFIG_KEY_1: "credential.https://github.com.helper",
    GIT_CONFIG_VALUE_1: AYUDANTE_DE_CREDENCIALES,
    GITHUB_TOKEN_LECTURA: "github_pat_abc",
  });
});

test("el asistente se puede cambiar para las pruebas", () => {
  const entorno = entornoParaGit(BASE, { techo: "/t", token: "github_pat_abc", ayudante: "/tmp/ayudante" });
  assert.equal(entorno.GIT_CONFIG_VALUE_1, "/tmp/ayudante");
  assert.equal(entorno.GIT_CEILING_DIRECTORIES, "/t");
});

test("descarta las variables vacías y un token vacío", () => {
  const entorno = entornoParaGit({ ...BASE, LANG: "" }, { techo: "/datos/repos", token: "" });
  assert.equal("LANG" in entorno, false);
  assert.equal("GITHUB_TOKEN_LECTURA" in entorno, false);
  assert.equal("GIT_CONFIG_COUNT" in entorno, false);
});
