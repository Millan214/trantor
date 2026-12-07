import { test } from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_HABLADO, largoParaVoz, prepararTextoParaVoz } from "../src/protocolo.js";

test("deja igual un texto corto y limpio", () => {
  assert.equal(prepararTextoParaVoz("Hola, ¿qué tal?"), "Hola, ¿qué tal?");
});

test("quita los caracteres de control, los invisibles y junta los espacios", () => {
  assert.equal(prepararTextoParaVoz("  uno\u0007dos\u001b[31m\n\ntres​‮ cuatro﻿  "), "uno dos [31m tres cuatro");
});

test("normaliza a NFC", () => {
  assert.equal(prepararTextoParaVoz("canción"), "canción");
});

test("quita las marcas de markdown y deja el texto de los enlaces", () => {
  const texto = "# Título\n\n- **uno** y _dos_\n* `tres`\n> cita\n1. Mira [la nota](https://example.com/x) ya";
  assert.equal(prepararTextoParaVoz(texto), "Título uno y dos tres cita 1. Mira la nota ya");
});

test("corta en el último final de frase antes del máximo", () => {
  const texto = `${"a".repeat(20)}. ${"b".repeat(20)}! ${"c".repeat(30)}.`;
  assert.equal(prepararTextoParaVoz(texto, 50), `${"a".repeat(20)}. ${"b".repeat(20)}!`);
});

test("sin final de frase, corta en el último espacio", () => {
  assert.equal(prepararTextoParaVoz("uno dos tres cuatro cinco", 12), "uno dos tres");
});

test("sin espacios, corta en el máximo", () => {
  assert.equal(prepararTextoParaVoz("x".repeat(30), 10), "x".repeat(10));
});

test("nunca pasa del máximo, contando lo que sea mayor de caracteres y unidades UTF-16", () => {
  const texto = "😀".repeat(400);
  const preparado = prepararTextoParaVoz(texto, 600);
  assert.ok(largoParaVoz(preparado) <= 600);
  assert.equal(largoParaVoz("😀"), 2);
  assert.equal(largoParaVoz("ñ"), 1);
});

test("un texto que solo tiene marcas o espacios queda vacío", () => {
  assert.equal(prepararTextoParaVoz("  ** __ ``  \n "), "");
});

test("por defecto el máximo es 600", () => {
  assert.ok(largoParaVoz(prepararTextoParaVoz("palabra ".repeat(200))) <= 600);
});

test("el máximo hablado vive en el protocolo para que la PWA limpie igual", () => {
  assert.equal(MAXIMO_HABLADO, 600);
});
