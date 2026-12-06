import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Aplicacion } from "../src/aplicacion.js";
import { escuchar } from "../src/escucha.js";
import { prepararEntorno } from "./apoyo.js";
import type { Entorno } from "./apoyo.js";

let carpeta: string;
let aplicacion: Aplicacion;
let entorno: Entorno;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-escucha-"));
  entorno = await prepararEntorno();
  aplicacion = entorno.aplicacion;
});

afterEach(async () => {
  await entorno.cerrar();
  await rm(carpeta, { recursive: true, force: true });
});

function pedirPorSocket(ruta: string): Promise<number> {
  return new Promise((resolver, rechazar) => {
    const peticion = request({ socketPath: ruta, path: "/no-existe" }, (respuesta) => {
      respuesta.resume();
      resolver(respuesta.statusCode ?? 0);
    });
    peticion.on("error", rechazar);
    peticion.end();
  });
}

test("en un socket Unix queda con permisos 0600 y responde", async () => {
  const ruta = join(carpeta, "web.sock");
  await escuchar(aplicacion, { tipo: "socket", ruta });
  const estado = await stat(ruta);
  assert.ok(estado.isSocket());
  assert.equal(estado.mode & 0o777, 0o600);
  assert.equal(await pedirPorSocket(ruta), 404);
});

test("sustituye un socket viejo que quedó de otro arranque", async () => {
  const ruta = join(carpeta, "web.sock");
  spawnSync(process.execPath, ["-e", "require(\"node:net\").createServer().listen(process.argv[1], () => process.kill(process.pid, \"SIGKILL\"))", ruta]);
  assert.ok((await stat(ruta)).isSocket());
  await escuchar(aplicacion, { tipo: "socket", ruta });
  assert.equal(await pedirPorSocket(ruta), 404);
});

test("no borra un archivo que no es un socket", async () => {
  const ruta = join(carpeta, "web.sock");
  await writeFile(ruta, "no soy un socket");
  await assert.rejects(escuchar(aplicacion, { tipo: "socket", ruta }));
  assert.equal(await readFile(ruta, "utf8"), "no soy un socket");
});

test("en TCP escucha solo en 127.0.0.1", async () => {
  await escuchar(aplicacion, { tipo: "tcp", direccion: "127.0.0.1", puerto: 0 });
  const direccion = aplicacion.server.address();
  assert.ok(direccion !== null && typeof direccion === "object");
  assert.equal(direccion.address, "127.0.0.1");
});
