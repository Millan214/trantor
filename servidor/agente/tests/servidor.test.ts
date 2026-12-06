import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { crearServidor } from "../src/servidor.js";

const SECRETO = "secreto_de_prueba-".repeat(3);
let servidor: Server;
let puerto: number;

interface Respuesta {
  codigo: number;
  cabeceras: Record<string, string | string[] | undefined>;
  cuerpo: string;
}

function pedir(metodo: string, ruta: string, cabeceras: Record<string, string> = {}, cuerpo?: string): Promise<Respuesta> {
  return new Promise((resolver, rechazar) => {
    const peticion = request({ host: "127.0.0.1", port: puerto, method: metodo, path: ruta, headers: cabeceras }, (respuesta) => {
      let recibido = "";
      respuesta.setEncoding("utf8");
      respuesta.on("data", (trozo: string) => (recibido += trozo));
      respuesta.on("end", () => resolver({ codigo: respuesta.statusCode ?? 0, cabeceras: respuesta.headers, cuerpo: recibido }));
    });
    peticion.on("error", rechazar);
    if (cuerpo !== undefined) peticion.write(cuerpo);
    peticion.end();
  });
}

const conSecreto = { authorization: `Bearer ${SECRETO}` };

before(async () => {
  servidor = crearServidor(SECRETO);
  await new Promise<void>((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  puerto = (servidor.address() as AddressInfo).port;
});

after(async () => {
  servidor.closeAllConnections();
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
});

test("sin cabecera responde 401", async () => {
  const respuesta = await pedir("GET", "/salud");
  assert.equal(respuesta.codigo, 401);
});

test("con un secreto erróneo responde 401", async () => {
  const respuesta = await pedir("GET", "/salud", { authorization: `Bearer ${"x".repeat(54)}` });
  assert.equal(respuesta.codigo, 401);
});

test("sin secreto no dice si la ruta existe", async () => {
  const respuesta = await pedir("GET", "/no-existe");
  assert.equal(respuesta.codigo, 401);
});

test("con el secreto, /salud responde 204", async () => {
  const respuesta = await pedir("GET", "/salud", conSecreto);
  assert.equal(respuesta.codigo, 204);
});

test("con el secreto, otra ruta responde 404", async () => {
  const respuesta = await pedir("GET", "/otra", conSecreto);
  assert.equal(respuesta.codigo, 404);
});

test("una consulta no cambia la ruta", async () => {
  const respuesta = await pedir("GET", "/salud?x=1", conSecreto);
  assert.equal(respuesta.codigo, 404);
});

test("con el secreto, POST /salud responde 405", async () => {
  const respuesta = await pedir("POST", "/salud", conSecreto);
  assert.equal(respuesta.codigo, 405);
  assert.equal(respuesta.cabeceras.allow, "GET");
});

test("una petición con cuerpo responde 413", async () => {
  const respuesta = await pedir("GET", "/salud", { ...conSecreto, "content-length": "10" }, "x".repeat(10));
  assert.equal(respuesta.codigo, 413);
});

test("ninguna respuesta enseña el secreto", async () => {
  const respuestas = await Promise.all([
    pedir("GET", "/salud"),
    pedir("GET", "/salud", conSecreto),
    pedir("GET", "/otra", conSecreto),
    pedir("POST", "/salud", conSecreto),
  ]);
  for (const respuesta of respuestas) {
    assert.ok(!JSON.stringify(respuesta).includes(SECRETO));
  }
});
