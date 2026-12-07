import { test } from "node:test";
import assert from "node:assert/strict";
import { CODIGOS_DE_ERROR, FORMATOS, LIMITES, MENSAJES_DE_ERROR, analizarMensajeCliente } from "../src/protocolo.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";

test("los formatos son una lista cerrada", () => {
  assert.deepEqual([...FORMATOS], ["audio/webm;codecs=opus", "audio/mp4"]);
});

test("cada código de error tiene su mensaje en español", () => {
  assert.ok(CODIGOS_DE_ERROR.includes("sin-respuesta"));
  for (const codigo of CODIGOS_DE_ERROR) assert.ok((MENSAJES_DE_ERROR[codigo] ?? "").length > 0, codigo);
});

test("los límites son los de la especificación", () => {
  assert.deepEqual(LIMITES, {
    trama: 64 * 1024,
    bytesPorTurno: 2 * 1024 * 1024,
    duracionMs: 120_000,
    silencioMs: 10_000,
    turnosPorMinuto: 10,
    socketsPorDispositivo: 3,
    pingMs: 30_000,
  });
});

test("entiende inicio, fin y cancelar", () => {
  assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/mp4" })), {
    tipo: "inicio",
    id: ID,
    proyecto: null,
    formato: "audio/mp4",
  });
  assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "inicio", id: ID, proyecto: "agua", formato: "audio/webm;codecs=opus" }))?.tipo, "inicio");
  assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "fin", id: ID })), { tipo: "fin", id: ID });
  assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "cancelar", id: ID })), { tipo: "cancelar", id: ID });
});

for (const [descripcion, texto] of [
  ["que no es JSON", "{"],
  ["que es una lista", "[]"],
  ["de tipo desconocido", JSON.stringify({ tipo: "borrar", id: ID })],
  ["con un id que no es UUID", JSON.stringify({ tipo: "fin", id: "1" })],
  ["con un id en mayúsculas", JSON.stringify({ tipo: "fin", id: ID.toUpperCase() })],
  ["con campos de más", JSON.stringify({ tipo: "fin", id: ID, extra: 1 })],
  ["sin proyecto", JSON.stringify({ tipo: "inicio", id: ID, formato: "audio/mp4" })],
  ["con un proyecto que no es texto", JSON.stringify({ tipo: "inicio", id: ID, proyecto: 3, formato: "audio/mp4" })],
  ["con un proyecto vacío", JSON.stringify({ tipo: "inicio", id: ID, proyecto: "", formato: "audio/mp4" })],
  ["con un proyecto larguísimo", JSON.stringify({ tipo: "inicio", id: ID, proyecto: "a".repeat(61), formato: "audio/mp4" })],
  ["con un formato desconocido", JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/wav" })],
  ["demasiado largo", JSON.stringify({ tipo: "fin", id: ID }) + " ".repeat(2000)],
] as [string, string][]) {
  test(`rechaza un mensaje ${descripcion}`, () => {
    assert.equal(analizarMensajeCliente(texto), null);
  });
}
