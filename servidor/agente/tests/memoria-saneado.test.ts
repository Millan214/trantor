import { test } from "node:test";
import assert from "node:assert/strict";
import { sanearTexto } from "../src/memoria/saneado.js";
import { pareceSecreto } from "../src/memoria/secretos.js";

test("quita caracteres de ancho cero y de dirección", () => {
  assert.equal(sanearTexto("ho​la‮ mun⁦do﻿"), "hola mundo");
});

test("quita caracteres de control y cambia tabuladores por espacios", () => {
  assert.equal(sanearTexto("a\u0000b\u001B[31mc\td"), "ab[31mc d");
});

test("normaliza a NFC y los finales de línea a LF", () => {
  assert.equal(sanearTexto("Árbol\r\nsí"), "Árbol\nsí".normalize("NFC"));
  assert.equal(sanearTexto("Á"), "Á");
});

test("los encabezados pierden sus almohadillas y los separadores desaparecen", () => {
  assert.equal(sanearTexto("# Uno\n  ### Dos\n---\n- lista"), "Uno\nDos\n- lista");
});

test("recorta espacios y no deja más de una línea en blanco seguida", () => {
  assert.equal(sanearTexto("  a  \n\n\n\nb   \n\n"), "a\n\nb");
});

for (const secreto of [
  "ghp_" + "Qw3rTy".repeat(6),
  "gho_" + "Qw3rTy".repeat(6),
  "github_pat_" + "11AAAAAAA0" + "x".repeat(40),
  "sk-ant-oat01-" + "AbC".repeat(10),
  "-----BEGIN RSA PRIVATE KEY-----",
  "Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123",
  "AKIA" + "ABCDEFGHIJKLMNOP",
  "xoxb-1234567890-abcdefghij",
  "Zx9_" + "aB3-".repeat(10),
]) {
  test(`reconoce como secreto ${secreto.slice(0, 10)}…`, () => {
    assert.equal(pareceSecreto(`antes ${secreto} después`), true);
  });
}

for (const normal of [
  "Hablamos de la voz de respaldo con Piper y de ElevenLabs.",
  "3f2b8c1e-9a4d-4c7e-8f1a-2b3c4d5e6f70",
  "03 Resources/Memoria/2026-12/2026-12-06T143005Z-voz-3f2b8c1e.md",
  "electroencefalografista-desoxirribonucleico",
]) {
  test(`no confunde con un secreto: ${normal.slice(0, 20)}…`, () => {
    assert.equal(pareceSecreto(normal), false);
  });
}

test("quita caracteres de etiqueta y selectores de variación, y cambia espacios raros por espacios normales", () => {
  assert.equal(sanearTexto("ho\u{E0041}\u{E0042}la️͏ a b　c"), "hola a b c");
});

for (const secreto of [
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc",
  "sk-proj-" + "a1B2c3D4e5".repeat(3),
  "sk_live_" + "abcdefghijklmnop12",
  "f".repeat(20) + "0123456789abcdef".repeat(3),
  "password: hunter2hunter2",
  "contraseña=Supercalifragil",
]) {
  test(`reconoce también ${secreto.slice(0, 12)}…`, () => {
    assert.equal(pareceSecreto(`antes ${secreto} después`), true);
  });
}
