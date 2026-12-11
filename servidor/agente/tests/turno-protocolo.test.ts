import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAXIMO_ARCHIVOS,
  MAXIMO_PETICION,
  MAXIMO_RESPUESTA,
  MAXIMO_TEXTO_PETICION,
  MAXIMO_TEXTO_RESPUESTA,
  analizarPeticionDeTurno,
  analizarRespuestaDeTurno,
  armarRespuestaDeTurno,
  rutaLegible,
} from "../src/turno/protocolo.js";

const BUENA = {
  id: "3f2b8c1e-9a4d-4c7e-8f1a-2b3c4d5e6f70",
  dispositivo: "AbCdEfGhIjKlMnOpQrSt_-",
  proyecto: "Trantor",
  texto: "Apunta que mañana llamo al fontanero.",
  origen: "voz",
};

function cuerpo(datos: unknown): Buffer {
  return Buffer.from(JSON.stringify(datos), "utf8");
}

test("acepta una petición válida", () => {
  assert.deepEqual(analizarPeticionDeTurno(cuerpo(BUENA)), BUENA);
  assert.deepEqual(analizarPeticionDeTurno(cuerpo({ ...BUENA, proyecto: null, origen: "texto" })), { ...BUENA, proyecto: null, origen: "texto" });
});

test(`acepta ${MAXIMO_TEXTO_PETICION} caracteres y saltos de línea`, () => {
  const texto = `${"𠀀".repeat(MAXIMO_TEXTO_PETICION - 2)}\na`;
  assert.equal(analizarPeticionDeTurno(cuerpo({ ...BUENA, texto }))?.texto, texto);
});

for (const [nombre, cambio] of [
  ["sin id", { id: undefined }],
  ["id que no es uuid", { id: "x" }],
  ["id en mayúsculas", { id: BUENA.id.toUpperCase() }],
  ["dispositivo corto", { dispositivo: "abc" }],
  ["dispositivo con otros caracteres", { dispositivo: "AbCdEfGhIjKlMnOpQrSt/+" }],
  ["proyecto vacío", { proyecto: "" }],
  ["proyecto con ..", { proyecto: "a..b" }],
  ["proyecto con barra", { proyecto: "a/b" }],
  ["proyecto oculto", { proyecto: ".git" }],
  ["proyecto en NFD", { proyecto: "Ágora" }],
  ["proyecto numérico", { proyecto: 3 }],
  ["texto vacío", { texto: "" }],
  ["texto largo", { texto: "a".repeat(MAXIMO_TEXTO_PETICION + 1) }],
  ["texto con control", { texto: "hola\u0007" }],
  ["texto con tabulador", { texto: "hola\tadiós" }],
  ["texto con invisibles", { texto: "hola​" }],
  ["texto en NFD", { texto: "canción" }],
  ["texto no es texto", { texto: ["x"] }],
  ["origen desconocido", { origen: "reloj" }],
  ["clave de más", { voz: "local" }],
] as const) {
  test(`rechaza una petición con ${nombre}`, () => {
    assert.equal(analizarPeticionDeTurno(cuerpo({ ...BUENA, ...cambio })), null);
  });
}

test("rechaza JSON inválido, listas, nulos y cuerpos grandes", () => {
  assert.equal(analizarPeticionDeTurno(Buffer.from("{")), null);
  assert.equal(analizarPeticionDeTurno(Buffer.from("[]")), null);
  assert.equal(analizarPeticionDeTurno(Buffer.from("null")), null);
  assert.equal(analizarPeticionDeTurno(Buffer.from([0xff, 0xfe])), null);
  const relleno = " ".repeat(MAXIMO_PETICION);
  assert.equal(analizarPeticionDeTurno(Buffer.from(`${JSON.stringify(BUENA)}${relleno}`)), null);
});

test("la ruta legible cambia lo raro por ? y recorta a 120", () => {
  assert.equal(rutaLegible("00 Inbox/Idea <x>\n.md"), "00 Inbox/Idea ?x??.md");
  assert.equal(rutaLegible("a".repeat(200)).length, 120);
});

test("arma una respuesta con 10 archivos como mucho y rutas legibles", () => {
  const archivos = Array.from({ length: 12 }, (_, numero) => `00 Inbox/n${numero}<.md`);
  const respuesta = armarRespuestaDeTurno("Hecho.", archivos, "rechazado");
  assert.equal(respuesta.archivos.length, MAXIMO_ARCHIVOS);
  assert.equal(respuesta.archivos[0], "00 Inbox/n0?.md");
  assert.deepEqual(analizarRespuestaDeTurno(Buffer.from(JSON.stringify(respuesta))), respuesta);
});

test(`la respuesta nunca pasa de ${MAXIMO_RESPUESTA} bytes`, () => {
  const archivos = Array.from({ length: 10 }, (_, numero) => `${numero}${"𠀀".repeat(60)}`);
  const respuesta = armarRespuestaDeTurno("𠀀".repeat(MAXIMO_TEXTO_RESPUESTA), archivos, null);
  const bytes = Buffer.byteLength(JSON.stringify(respuesta));
  assert.ok(bytes <= MAXIMO_RESPUESTA, String(bytes));
  assert.ok(Array.from(respuesta.texto).length > 3000);
  assert.deepEqual(analizarRespuestaDeTurno(Buffer.from(JSON.stringify(respuesta))), respuesta);
});

test("acepta respuestas válidas", () => {
  for (const respuesta of [
    { texto: "Hecho.", archivos: [], aviso: null },
    { texto: "Hecho.\nY más.", archivos: ["00 Inbox/a.md"], aviso: "conflicto" },
    { texto: "x", archivos: [], aviso: "sin-sincronizar" },
    { texto: "x", archivos: [], aviso: "sin-guardar" },
  ]) {
    assert.deepEqual(analizarRespuestaDeTurno(cuerpo(respuesta)), respuesta);
  }
});

for (const [nombre, respuesta] of [
  ["sin aviso", { texto: "x", archivos: [] }],
  ["clave de más", { texto: "x", archivos: [], aviso: null, extra: 1 }],
  ["texto vacío", { texto: "", archivos: [], aviso: null }],
  ["texto largo", { texto: "a".repeat(MAXIMO_TEXTO_RESPUESTA + 1), archivos: [], aviso: null }],
  ["texto con control", { texto: "a\u0000", archivos: [], aviso: null }],
  ["aviso desconocido", { texto: "x", archivos: [], aviso: "otro" }],
  ["once archivos", { texto: "x", archivos: Array.from({ length: 11 }, () => "a.md"), aviso: null }],
  ["ruta rara", { texto: "x", archivos: ["a<b"], aviso: null }],
  ["ruta vacía", { texto: "x", archivos: [""], aviso: null }],
  ["ruta larga", { texto: "x", archivos: ["a".repeat(121)], aviso: null }],
  ["archivos que no son lista", { texto: "x", archivos: "a.md", aviso: null }],
] as const) {
  test(`rechaza una respuesta ${nombre}`, () => {
    assert.equal(analizarRespuestaDeTurno(cuerpo(respuesta)), null);
  });
}

test("rechaza una respuesta de más de 16 KiB", () => {
  const grande = Buffer.from(JSON.stringify({ texto: "x", archivos: [], aviso: null }) + " ".repeat(MAXIMO_RESPUESTA));
  assert.equal(analizarRespuestaDeTurno(grande), null);
});
