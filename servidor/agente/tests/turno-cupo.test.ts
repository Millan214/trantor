import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CupoDeTurnos, diaDeMadrid } from "../src/turno/cupo.js";

const HOY = Date.parse("2026-12-07T10:00:00Z");
const MANANA = Date.parse("2026-12-07T23:30:00Z");
let base: string;
let contador = 0;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor cupo "));
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

function archivoNuevo(): string {
  contador += 1;
  return join(base, `agente ${contador}`, "consumo-turnos.json");
}

test("el día se cuenta en Madrid", () => {
  assert.equal(diaDeMadrid(HOY), "2026-12-07");
  assert.equal(diaDeMadrid(MANANA), "2026-12-08");
});

test("reserva hasta el tope y después se niega", async () => {
  const cupo = new CupoDeTurnos({ archivo: archivoNuevo(), tope: 3, topeCosteUsd: null });
  assert.equal(await cupo.reservar(HOY), 1);
  assert.equal(await cupo.reservar(HOY), 2);
  assert.equal(await cupo.reservar(HOY), 3);
  assert.equal(await cupo.reservar(HOY), null);
  assert.equal(await cupo.reservar(MANANA), 1);
});

test("el consumo se guarda en disco con modo 0600 y sobrevive a un reinicio", async () => {
  const archivo = archivoNuevo();
  await new CupoDeTurnos({ archivo, tope: 2, topeCosteUsd: null }).reservar(HOY);
  assert.equal((await stat(archivo)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(archivo, "utf8")), { version: 1, dia: "2026-12-07", turnos: 1, costeUsd: 0 });
  const otro = new CupoDeTurnos({ archivo, tope: 2, topeCosteUsd: null });
  assert.equal(await otro.reservar(HOY), 2);
  assert.equal(await otro.reservar(HOY), null);
});

test("un archivo ilegible agota el día y se recupera al siguiente", async () => {
  const archivo = archivoNuevo();
  await new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null }).reservar(HOY);
  await writeFile(archivo, "{roto");
  const cupo = new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null });
  assert.equal(await cupo.reservar(HOY), null);
  assert.equal(await new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null }).reservar(HOY), null);
  assert.equal(await new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null }).reservar(MANANA), 1);
});

test("un enlace en lugar del archivo cuenta como ilegible y no se sigue", async () => {
  const archivo = archivoNuevo();
  await new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null }).reservar(HOY);
  const fuera = join(base, `fuera-${contador}.json`);
  await writeFile(fuera, JSON.stringify({ version: 1, dia: "2026-12-07", turnos: 0, costeUsd: 0 }));
  await rm(archivo);
  await symlink(fuera, archivo);
  const cupo = new CupoDeTurnos({ archivo, tope: 5, topeCosteUsd: null });
  assert.equal(await cupo.reservar(HOY), null);
  assert.equal(JSON.parse(await readFile(fuera, "utf8")).turnos, 0);
});

test("con tope de coste se niega al llegar a él", async () => {
  const cupo = new CupoDeTurnos({ archivo: archivoNuevo(), tope: 100, topeCosteUsd: 2 });
  assert.equal(await cupo.reservar(HOY), 1);
  await cupo.anotarCoste(1.5, HOY);
  assert.equal(await cupo.reservar(HOY), 2);
  await cupo.anotarCoste(0.5, HOY);
  assert.equal(await cupo.reservar(HOY), null);
  assert.equal(await cupo.reservar(MANANA), 1);
});

test("sin tope de coste, el coste se apunta pero no limita", async () => {
  const archivo = archivoNuevo();
  const cupo = new CupoDeTurnos({ archivo, tope: 100, topeCosteUsd: null });
  await cupo.reservar(HOY);
  await cupo.anotarCoste(5, HOY);
  assert.equal(await cupo.reservar(HOY), 2);
  assert.equal(JSON.parse(await readFile(archivo, "utf8")).costeUsd, 5);
});
