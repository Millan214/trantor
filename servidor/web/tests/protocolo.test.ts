import { test } from "node:test";
import assert from "node:assert/strict";
import { CODIGOS_CON_RESPALDO, CODIGOS_DE_ERROR, ESTADOS, FORMATOS, LIMITES, MAXIMO_TEXTO, MENSAJES_DE_ERROR, PREFERENCIAS_DE_VOZ, analizarMensajeCliente, quitarInvisibles } from "../src/protocolo.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";

test("los formatos son una lista cerrada", () => {
  assert.deepEqual([...FORMATOS], ["audio/webm;codecs=opus", "audio/mp4"]);
});

test("cada código de error tiene su mensaje en español", () => {
  assert.ok(CODIGOS_DE_ERROR.includes("sin-respuesta"));
  for (const codigo of CODIGOS_DE_ERROR) assert.ok((MENSAJES_DE_ERROR[codigo] ?? "").length > 0, codigo);
});

test("los estados incluyen transcribiendo entre recibiendo y pensando", () => {
  assert.deepEqual([...ESTADOS], ["recibiendo", "transcribiendo", "pensando"]);
});

test("los errores de transcripción tienen mensaje y abren el respaldo de texto", () => {
  assert.deepEqual([...CODIGOS_CON_RESPALDO], ["sin-voz", "transcripcion-fallida", "sin-creditos", "tope-diario", "sin-transcriptor"]);
  for (const codigo of CODIGOS_CON_RESPALDO) {
    assert.ok(CODIGOS_DE_ERROR.includes(codigo), codigo);
    assert.match(MENSAJES_DE_ERROR[codigo], /escr[ií]b/i, codigo);
  }
});

test("entiende un turno escrito con saltos de línea, hasta 2000 caracteres", () => {
  assert.equal(MAXIMO_TEXTO, 2000);
  assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: "agua", texto: "hola\nadiós" })), {
    tipo: "texto",
    id: ID,
    proyecto: "agua",
    texto: "hola\nadiós",
  });
  const largo = "ñ".repeat(2000);
  assert.equal(analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: largo }))?.tipo, "texto");
  const emojis = "😀".repeat(2000);
  assert.equal(analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: emojis }))?.tipo, "texto");
});

test("un turno escrito se normaliza a NFC", () => {
  const mensaje = analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "café" }));
  assert.equal(mensaje?.tipo === "texto" ? mensaje.texto : null, "café");
});

for (const invisible of ["​", "‏", "‪", "‮", "⁠", "⁩", "﻿", "\ud800", "\udc00"]) {
  test(`rechaza un turno escrito con el carácter invisible U+${invisible.charCodeAt(0).toString(16).toUpperCase()}`, () => {
    assert.equal(analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: `hola${invisible}adiós` })), null);
  });
}

test("quitarInvisibles quita los caracteres de formato y los sustitutos sueltos y normaliza a NFC", () => {
  assert.equal(quitarInvisibles("a​b‮c⁦d﻿e\ud800f\udc00g café 😀"), "abcdefg café 😀");
});

test("los límites son los de la especificación", () => {
  assert.deepEqual(LIMITES, {
    trama: 64 * 1024,
    bytesPorTurno: 1024 * 1024,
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
  ["demasiado largo", JSON.stringify({ tipo: "fin", id: ID }) + " ".repeat(8200)],
  ["de texto vacío", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "" })],
  ["de texto que no es texto", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: 3 })],
  ["de texto sin proyecto", JSON.stringify({ tipo: "texto", id: ID, texto: "hola" })],
  ["de texto con campos de más", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola", formato: "audio/mp4" })],
  ["de texto con un proyecto vacío", JSON.stringify({ tipo: "texto", id: ID, proyecto: "", texto: "hola" })],
  ["de texto con más de 2000 caracteres", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "a".repeat(2001) })],
  ["de texto con un carácter de control", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola\u0007" })],
  ["de texto con un tabulador", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "a\tb" })],
  ["de texto con un retorno de carro", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "a\rb" })],
  ["de texto con un carácter de control C1", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "a\u0085b" })],
] as [string, string][]) {
  test(`rechaza un mensaje ${descripcion}`, () => {
    assert.equal(analizarMensajeCliente(texto), null);
  });
}

test("la voz de salida tiene formato, tamaños y motivos cerrados", async () => {
  const protocolo = await import("../src/protocolo.js");
  assert.equal(protocolo.FORMATO_DE_VOZ, "audio/mpeg");
  assert.equal(protocolo.TRAMA_DE_VOZ, 16 * 1024);
  assert.equal(protocolo.MAXIMO_VOZ, 1024 * 1024);
  assert.ok(protocolo.TRAMA_DE_VOZ <= LIMITES.trama);
  assert.deepEqual([...protocolo.MOTIVOS_SIN_VOZ], ["sin-creditos", "tope-diario", "fallida", "sin-sintetizador"]);
  for (const motivo of protocolo.MOTIVOS_SIN_VOZ) assert.ok(protocolo.AVISOS_SIN_VOZ[motivo].length > 0, motivo);
});

test("las preferencias de voz son una lista cerrada", () => {
  assert.deepEqual([...PREFERENCIAS_DE_VOZ], ["elevenlabs", "local", "callada"]);
});

for (const voz of ["elevenlabs", "local", "callada"] as const) {
  test(`inicio y texto aceptan la preferencia de voz ${voz}`, () => {
    assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/mp4", voz })), {
      tipo: "inicio",
      id: ID,
      proyecto: null,
      formato: "audio/mp4",
      voz,
    });
    assert.deepEqual(analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: "agua", texto: "hola", voz })), {
      tipo: "texto",
      id: ID,
      proyecto: "agua",
      texto: "hola",
      voz,
    });
  });
}

test("sin preferencia de voz el mensaje sigue valiendo y no la inventa", () => {
  const inicio = analizarMensajeCliente(JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/mp4" }));
  const texto = analizarMensajeCliente(JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola" }));
  assert.equal(inicio !== null && "voz" in inicio, false);
  assert.equal(texto !== null && "voz" in texto, false);
});

for (const [descripcion, texto] of [
  ["de inicio con una voz desconocida", JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/mp4", voz: "google" })],
  ["de inicio con la voz a null", JSON.stringify({ tipo: "inicio", id: ID, proyecto: null, formato: "audio/mp4", voz: null })],
  ["de texto con la voz en mayúsculas", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola", voz: "LOCAL" })],
  ["de texto con la voz que no es texto", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola", voz: 1 })],
  ["de texto con voz y campos de más", JSON.stringify({ tipo: "texto", id: ID, proyecto: null, texto: "hola", voz: "local", extra: 1 })],
  ["de fin con voz", JSON.stringify({ tipo: "fin", id: ID, voz: "local" })],
  ["de cancelar con voz", JSON.stringify({ tipo: "cancelar", id: ID, voz: "local" })],
] as [string, string][]) {
  test(`rechaza un mensaje ${descripcion}`, () => {
    assert.equal(analizarMensajeCliente(texto), null);
  });
}
