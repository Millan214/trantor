import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CupoDeTranscripcion, CupoDeVoz, CupoDiario, diaDeMadrid } from "../src/voz/cupo.js";

const MEDIODIA = Date.parse("2026-12-07T12:00:00Z");
const NOCHE_EN_MADRID = Date.parse("2026-12-07T22:59:59Z");
const MANANA_EN_MADRID = Date.parse("2026-12-07T23:00:00Z");
let carpeta: string;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-cupo-"));
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

test("el día es el de Madrid, también en verano", () => {
  assert.equal(diaDeMadrid(NOCHE_EN_MADRID), "2026-12-07");
  assert.equal(diaDeMadrid(MANANA_EN_MADRID), "2026-12-08");
  assert.equal(diaDeMadrid(Date.parse("2026-07-01T21:59:59Z")), "2026-07-01");
  assert.equal(diaDeMadrid(Date.parse("2026-07-01T22:00:00Z")), "2026-07-02");
});

test("reserva hasta el tope exacto y ni un segundo más", async () => {
  const cupo = await CupoDeTranscripcion.abrir(carpeta, 1);
  assert.equal(await cupo.reservar(59, MEDIODIA), "ok");
  assert.equal(await cupo.reservar(1, MEDIODIA), "ok");
  assert.equal(cupo.hoy(MEDIODIA), 60);
  assert.equal(await cupo.reservar(1, MEDIODIA), "tope-diario");
  assert.equal(cupo.hoy(MEDIODIA), 60);
});

test("una reserva que no cabe entera no gasta nada", async () => {
  const cupo = await CupoDeTranscripcion.abrir(carpeta, 1);
  assert.equal(await cupo.reservar(50, MEDIODIA), "ok");
  assert.equal(await cupo.reservar(11, MEDIODIA), "tope-diario");
  assert.equal(await cupo.reservar(10, MEDIODIA), "ok");
});

test("al cambiar el día en Madrid, el cupo vuelve a empezar", async () => {
  const cupo = await CupoDeTranscripcion.abrir(carpeta, 1);
  assert.equal(await cupo.reservar(60, NOCHE_EN_MADRID), "ok");
  assert.equal(await cupo.reservar(1, NOCHE_EN_MADRID), "tope-diario");
  assert.equal(cupo.hoy(MANANA_EN_MADRID), 0);
  assert.equal(await cupo.reservar(1, MANANA_EN_MADRID), "ok");
  assert.equal(cupo.hoy(MANANA_EN_MADRID), 1);
});

test("lo gastado sobrevive a un reinicio y se guarda 0600", async () => {
  const primero = await CupoDeTranscripcion.abrir(carpeta, 2);
  await primero.reservar(100, MEDIODIA);
  const segundo = await CupoDeTranscripcion.abrir(carpeta, 2);
  assert.equal(segundo.hoy(MEDIODIA), 100);
  assert.equal(await segundo.reservar(21, MEDIODIA), "tope-diario");
  assert.equal(await segundo.reservar(20, MEDIODIA), "ok");
  const ruta = join(carpeta, "consumo-stt.json");
  assert.deepEqual(JSON.parse(await readFile(ruta, "utf8")), { version: 1, dia: "2026-12-07", segundos: 120 });
  if (process.platform !== "win32") assert.equal((await stat(ruta)).mode & 0o777, 0o600);
});

test("un reinicio otro día no arrastra lo de ayer", async () => {
  const primero = await CupoDeTranscripcion.abrir(carpeta, 1);
  await primero.reservar(60, NOCHE_EN_MADRID);
  const segundo = await CupoDeTranscripcion.abrir(carpeta, 1);
  assert.equal(await segundo.reservar(60, MANANA_EN_MADRID), "ok");
});

for (const [descripcion, contenido] of [
  ["que no es JSON", "{"],
  ["sin versión", JSON.stringify({ dia: "2026-12-07", segundos: 3 })],
  ["con segundos negativos", JSON.stringify({ version: 1, dia: "2026-12-07", segundos: -5 })],
  ["con segundos decimales", JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 1.5 })],
  ["con un día mal escrito", JSON.stringify({ version: 1, dia: "7/12/2026", segundos: 3 })],
  ["con campos de más", JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 3, extra: true })],
] as [string, string][]) {
  test(`un archivo ${descripcion} deja el día de hoy agotado como cupo ilegible, también tras reiniciar, y mañana vuelve a empezar`, async () => {
    await writeFile(join(carpeta, "consumo-stt.json"), contenido, { mode: 0o600 });
    const cupo = await CupoDeTranscripcion.abrir(carpeta, 10);
    assert.equal(await cupo.reservar(1, MEDIODIA), "cupo-ilegible");
    assert.equal(await cupo.reservar(1, MEDIODIA), "cupo-ilegible");
    const reiniciado = await CupoDeTranscripcion.abrir(carpeta, 10);
    assert.equal(await reiniciado.reservar(1, MEDIODIA), "cupo-ilegible");
    assert.equal(await reiniciado.reservar(1, MANANA_EN_MADRID), "ok");
    assert.equal(await reiniciado.reservar(1, MANANA_EN_MADRID), "ok");
  });
}

test("se niega a leer el archivo si es un enlace", async (contexto) => {
  if (process.platform === "win32") {
    contexto.skip("los enlaces simbólicos piden permisos en Windows");
    return;
  }
  await writeFile(join(carpeta, "otro.json"), JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 0 }));
  await symlink(join(carpeta, "otro.json"), join(carpeta, "consumo-stt.json"));
  await assert.rejects(CupoDeTranscripcion.abrir(carpeta, 10));
});

test("las reservas a la vez no se pasan del tope", async () => {
  const cupo = await CupoDeTranscripcion.abrir(carpeta, 1);
  const resultados = await Promise.all(Array.from({ length: 10 }, () => cupo.reservar(10, MEDIODIA)));
  assert.equal(resultados.filter((resultado) => resultado === "ok").length, 6);
  assert.equal(cupo.hoy(MEDIODIA), 60);
});

test("lee el archivo de transcripción que escribía F2.3", async () => {
  await writeFile(join(carpeta, "consumo-stt.json"), JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 590 }), { mode: 0o600 });
  const cupo = await CupoDeTranscripcion.abrir(carpeta, 10);
  assert.equal(cupo.hoy(MEDIODIA), 590);
  assert.equal(await cupo.reservar(11, MEDIODIA), "tope-diario");
  assert.equal(await cupo.reservar(10, MEDIODIA), "ok");
  await writeFile(join(carpeta, "consumo-stt.json"), JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 1, ilegible: true }), { mode: 0o600 });
  const marcado = await CupoDeTranscripcion.abrir(carpeta, 10);
  assert.equal(await marcado.reservar(1, MEDIODIA), "ok");
});

test("el cupo de voz cuenta caracteres en su propio archivo", async () => {
  const transcripcion = await CupoDeTranscripcion.abrir(carpeta, 1);
  const voz = await CupoDeVoz.abrir(carpeta, 300);
  assert.equal(await voz.reservar(250, MEDIODIA), "ok");
  assert.equal(await voz.reservar(51, MEDIODIA), "tope-diario");
  assert.equal(await voz.reservar(50, MEDIODIA), "ok");
  assert.equal(transcripcion.hoy(MEDIODIA), 0);
  const ruta = join(carpeta, "consumo-tts.json");
  assert.deepEqual(JSON.parse(await readFile(ruta, "utf8")), { version: 1, dia: "2026-12-07", caracteres: 300 });
  if (process.platform !== "win32") assert.equal((await stat(ruta)).mode & 0o777, 0o600);
  const reiniciado = await CupoDeVoz.abrir(carpeta, 300);
  assert.equal(reiniciado.hoy(MEDIODIA), 300);
});

test("el cupo de voz no acepta un archivo con el campo de la transcripción", async () => {
  await writeFile(join(carpeta, "consumo-tts.json"), JSON.stringify({ version: 1, dia: "2026-12-07", segundos: 3 }), { mode: 0o600 });
  const voz = await CupoDeVoz.abrir(carpeta, 300);
  assert.equal(await voz.reservar(1, MEDIODIA), "cupo-ilegible");
});

test("un cupo diario genérico con su archivo, su campo y su tope", async () => {
  const cupo = await CupoDiario.abrir(carpeta, { archivo: "consumo-prueba.json", campo: "unidades", tope: 5 });
  assert.equal(await cupo.reservar(5, MEDIODIA), "ok");
  assert.equal(await cupo.reservar(1, MEDIODIA), "tope-diario");
  assert.deepEqual(JSON.parse(await readFile(join(carpeta, "consumo-prueba.json"), "utf8")), { version: 1, dia: "2026-12-07", unidades: 5 });
});
