import { test } from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_FALLOS, MAXIMO_PENDIENTES, Solicitudes, VIDA_SOLICITUD_MS } from "../src/acceso/solicitudes.js";

const AHORA = Date.parse("2026-12-06T12:00:00Z");

function otroCodigo(codigo: string): string {
  return String((Number(codigo) + 1) % 1_000_000).padStart(6, "0");
}

test("crea una solicitud con id público, secreto y código de 6 dígitos", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  assert.match(nueva.id, /^[A-Za-z0-9_-]{22}$/);
  assert.match(nueva.secreto, /^[A-Za-z0-9_-]{43}$/);
  assert.match(nueva.codigo, /^\d{6}$/);
  assert.equal(nueva.caduca, AHORA + VIDA_SOLICITUD_MS);
  const pendientes = solicitudes.pendientes(AHORA);
  assert.deepEqual(pendientes, [{ id: nueva.id, nombre: "Tableta", creada: AHORA, caduca: AHORA + VIDA_SOLICITUD_MS }]);
});

test(`como mucho ${MAXIMO_PENDIENTES} pendientes; al caducar deja sitio`, () => {
  const solicitudes = new Solicitudes();
  for (let indice = 0; indice < MAXIMO_PENDIENTES; indice += 1) assert.ok(solicitudes.crear(`d${indice}`, AHORA) !== null);
  assert.equal(solicitudes.crear("otra", AHORA), null);
  assert.ok(solicitudes.crear("otra", AHORA + VIDA_SOLICITUD_MS) !== null);
});

test("aprobada con el código, se reclama una sola vez", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA), { estado: "pendiente" });
  assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", nueva.codigo, AHORA + 1), { resultado: "aprobada", nombre: "Tableta" });
  assert.deepEqual(solicitudes.pendientes(AHORA + 1), []);
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA + 2), { estado: "aprobada", nombre: "Tableta" });
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA + 3), { estado: "caducada" });
});

test("el id público no sirve para reclamar", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  solicitudes.decidir(nueva.id, "aprobar", nueva.codigo, AHORA);
  assert.deepEqual(solicitudes.reclamar(nueva.id, AHORA), { estado: "caducada" });
});

test(`con ${MAXIMO_FALLOS} códigos malos queda rechazada`, () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  const malo = otroCodigo(nueva.codigo);
  for (let intento = 1; intento < MAXIMO_FALLOS; intento += 1) {
    assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", malo, AHORA), { resultado: "codigo-incorrecto" });
  }
  assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", malo, AHORA), { resultado: "rechazada-por-codigo", nombre: "Tableta" });
  assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", nueva.codigo, AHORA), { resultado: "desconocida" });
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA), { estado: "rechazada" });
});

test("rechazar no pide el código", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  assert.deepEqual(solicitudes.decidir(nueva.id, "rechazar", undefined, AHORA), { resultado: "rechazada", nombre: "Tableta" });
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA), { estado: "rechazada" });
});

test("aprobar sin código cuenta como código malo", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", undefined, AHORA), { resultado: "codigo-incorrecto" });
});

test("a los 5 minutos ya no se puede aprobar ni reclamar", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  const tarde = AHORA + VIDA_SOLICITUD_MS;
  assert.deepEqual(solicitudes.decidir(nueva.id, "aprobar", nueva.codigo, tarde), { resultado: "desconocida" });
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, tarde), { estado: "caducada" });
});

test("una aprobada que no se reclama a tiempo caduca", () => {
  const solicitudes = new Solicitudes();
  const nueva = solicitudes.crear("Tableta", AHORA);
  assert.ok(nueva !== null);
  solicitudes.decidir(nueva.id, "aprobar", nueva.codigo, AHORA);
  assert.deepEqual(solicitudes.reclamar(nueva.secreto, AHORA + VIDA_SOLICITUD_MS), { estado: "caducada" });
});

for (const malo of [undefined, 42, "", "corto", "A".repeat(44)]) {
  test(`reclamar con ${JSON.stringify(malo)} da caducada`, () => {
    assert.deepEqual(new Solicitudes().reclamar(malo, AHORA), { estado: "caducada" });
  });
}
