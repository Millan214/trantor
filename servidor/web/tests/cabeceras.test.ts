import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { cabecerasDeSeguridad } from "../src/cabeceras.js";
import type { Aplicacion } from "../src/aplicacion.js";
import { USUARIO_DE_PRUEBA, prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

const ORIGEN = "https://giskard.tailnet-abc.ts.net";
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' wss://giskard.tailnet-abc.ts.net; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

let carpeta: string;
let aplicacion: Aplicacion;
let entorno: Entorno;
let registro = "";

before(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-publico-"));
  await writeFile(join(carpeta, "index.html"), "<!doctype html><html lang=\"es\"></html>");
  const destino = new Writable({
    write(trozo: Buffer, _codificacion, listo) {
      registro += trozo.toString("utf8");
      listo();
    },
  });
  entorno = await prepararEntorno({ origenWeb: ORIGEN, carpetaPublica: carpeta, registroDePeticiones: destino });
  aplicacion = entorno.aplicacion;
});

after(async () => {
  await entorno.cerrar();
  await rm(carpeta, { recursive: true, force: true });
});

test("la CSP es exacta y conecta solo con el propio origen por wss", () => {
  const cabeceras = cabecerasDeSeguridad(ORIGEN);
  assert.equal(cabeceras["content-security-policy"], CSP);
  assert.equal(cabeceras["x-content-type-options"], "nosniff");
  assert.equal(cabeceras["referrer-policy"], "no-referrer");
  assert.match(cabeceras["permissions-policy"] ?? "", /(^|, )microphone=\(self\)(,|$)/);
  assert.match(cabeceras["strict-transport-security"] ?? "", /^max-age=\d{8,}; includeSubDomains$/);
});

test("en desarrollo local la CSP conecta por ws con el mismo puerto", () => {
  assert.match(cabecerasDeSeguridad("http://localhost:5173")["content-security-policy"] ?? "", /connect-src 'self' ws:\/\/localhost:5173;/);
});

test("la interfaz estática se sirve sin sesión y con las cabeceras", async () => {
  const respuesta = await aplicacion.inject({ method: "GET", url: "/" });
  assert.equal(respuesta.statusCode, 200);
  assert.match(respuesta.body, /lang="es"/);
  assert.equal(respuesta.headers["content-security-policy"], CSP);
  assert.equal(respuesta.headers["x-content-type-options"], "nosniff");
});

test("los 404 llevan la CSP y un error de la tabla cerrada", async () => {
  const respuesta = await aplicacion.inject({ method: "GET", url: "/api/no-existe/<script>", headers: { "tailscale-user-login": USUARIO_DE_PRUEBA } });
  assert.equal(respuesta.statusCode, 404);
  assert.equal(respuesta.headers["content-security-policy"], CSP);
  assert.equal(respuesta.headers["cache-control"], "no-store");
  assert.deepEqual(respuesta.json(), { error: "no-encontrada", mensaje: "No existe." });
});

test("un archivo estático que no existe también lleva la CSP", async () => {
  const respuesta = await aplicacion.inject({ method: "GET", url: "/no-esta.js" });
  assert.equal(respuesta.statusCode, 404);
  assert.equal(respuesta.headers["content-security-policy"], CSP);
});

test("no dice qué servidor es", async () => {
  const respuesta = await aplicacion.inject({ method: "GET", url: "/" });
  assert.equal(respuesta.headers["server"], undefined);
  assert.equal(respuesta.headers["x-powered-by"], undefined);
});

test("el registro de peticiones no escribe la cookie, las cabeceras ni la consulta", async () => {
  await aplicacion.inject({
    method: "GET",
    url: "/api/sesion?zqxw=1",
    headers: { cookie: "__Host-sesion=s1.cookiesecreta", "tailscale-user-login": "persona@example.com", "user-agent": "agente-raro" },
  });
  assert.notEqual(registro, "");
  for (const prohibido of ["cookiesecreta", "persona@example.com", "agente-raro", "zqxw", "cookie", "headers"]) {
    assert.equal(registro.includes(prohibido), false, prohibido);
  }
});

test("una ruta de /api sin identidad también lleva la CSP", async () => {
  const respuesta = await aplicacion.inject({ method: "GET", url: "/api/no-existe" });
  assert.equal(respuesta.statusCode, 403);
  assert.equal(respuesta.headers["content-security-policy"], CSP);
});

test("la voz de salida no abre la CSP: ni blob:, ni data:, ni ElevenLabs", () => {
  for (const origen of [ORIGEN, "http://localhost:5173"]) {
    const csp = cabecerasDeSeguridad(origen)["content-security-policy"] ?? "";
    assert.ok(csp.length > 0);
    for (const prohibido of ["blob:", "data:", "elevenlabs", "media-src", "*"]) assert.equal(csp.toLowerCase().includes(prohibido), false, prohibido);
  }
});
