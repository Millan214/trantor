import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAXIMO_VISIBLES, Registro } from "../src/acceso/registro.js";

const INICIO = Date.parse("2026-12-06T12:00:00Z");
let carpeta: string;
let salida: string[];

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-registro-"));
  salida = [];
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

const abrir = (limiteBytes?: number): Promise<Registro> =>
  Registro.abrir(carpeta, { salida: (linea) => salida.push(linea), ...(limiteBytes === undefined ? {} : { limiteBytes }) });

test("anota en registro.jsonl (0600) y en la salida, con el nombre saneado", async () => {
  const registro = await abrir();
  await registro.anotar("emparejado", { dispositivo: "A".repeat(22), nombre: "Móvil‮\nraro", detalle: "primero" }, INICIO);
  const lineas = (await readFile(join(carpeta, "registro.jsonl"), "utf8")).trim().split("\n");
  assert.equal(lineas.length, 1);
  assert.deepEqual(JSON.parse(lineas[0] ?? ""), {
    fecha: "2026-12-06T12:00:00.000Z",
    evento: "emparejado",
    dispositivo: "A".repeat(22),
    nombre: "Móvil raro",
    detalle: "primero",
  });
  assert.equal((await stat(join(carpeta, "registro.jsonl"))).mode & 0o777, 0o600);
  assert.equal(salida.length, 1);
  assert.ok(salida[0]?.includes("\"evento\":\"emparejado\""));
});

test("muestra los últimos 50, el más reciente primero, también tras volver a abrir", async () => {
  const registro = await abrir();
  for (let indice = 0; indice < 60; indice += 1) await registro.anotar("revocado", {}, INICIO + indice * 1000);
  assert.equal(registro.ultimos().length, MAXIMO_VISIBLES);
  assert.equal(registro.ultimos()[0]?.fecha, new Date(INICIO + 59_000).toISOString());
  const otro = await abrir();
  assert.equal(otro.ultimos().length, MAXIMO_VISIBLES);
  assert.equal(otro.ultimos()[0]?.fecha, new Date(INICIO + 59_000).toISOString());
});

test("rota al llegar al límite", async () => {
  const registro = await abrir(400);
  for (let indice = 0; indice < 10; indice += 1) await registro.anotar("revocado", {}, INICIO + indice);
  assert.ok((await stat(join(carpeta, "registro.jsonl"))).size <= 400);
  assert.ok((await stat(join(carpeta, "registro.jsonl.1"))).size > 0);
  assert.equal(registro.ultimos().length, 10);
});

test("ignora líneas que no entiende al abrir", async () => {
  await writeFile(join(carpeta, "registro.jsonl"), `basura\n${JSON.stringify({ fecha: "x", evento: "inventado" })}\n`, { mode: 0o600 });
  const registro = await abrir();
  assert.deepEqual(registro.ultimos(), []);
});

test("no escribe a través de un enlace", async () => {
  await writeFile(join(carpeta, "otro"), "");
  await symlink(join(carpeta, "otro"), join(carpeta, "registro.jsonl"));
  await assert.rejects(abrir());
});

test("los rechazos se anotan como mucho una vez por minuto y tipo, con los suprimidos", async () => {
  const registro = await abrir();
  for (let indice = 0; indice < 500; indice += 1) await registro.anotar("identidad-rechazada", {}, INICIO + indice);
  await registro.anotar("origen-rechazado", {}, INICIO + 600);
  await registro.anotar("emparejado", { detalle: "primero" }, INICIO + 700);
  await registro.anotar("identidad-rechazada", {}, INICIO + 60_000);
  const lineas = (await readFile(join(carpeta, "registro.jsonl"), "utf8")).trim().split("\n").map((linea) => JSON.parse(linea));
  assert.deepEqual(
    lineas.map((suceso) => [suceso.evento, suceso.suprimidos]),
    [["identidad-rechazada", undefined], ["origen-rechazado", undefined], ["emparejado", undefined], ["identidad-rechazada", 499]],
  );
  assert.equal(salida.length, 4);
});

test("si falla la escritura, anotar no falla y el suceso sale por la salida", async () => {
  const registro = await abrir();
  const { mkdir } = await import("node:fs/promises");
  await mkdir(join(carpeta, "registro.jsonl"));
  await registro.anotar("revocado", { detalle: "otro" }, INICIO);
  assert.ok(salida.some((linea) => linea.includes("\"evento\":\"revocado\"")));
  assert.ok(salida.some((linea) => linea.includes("no se pudo escribir")));
  assert.equal(registro.ultimos()[0]?.evento, "revocado");
});
