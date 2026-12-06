import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AlmacenDeDispositivos, ErrorDeAlmacen, MAXIMO_ACTIVOS, MAXIMO_GUARDADOS } from "../src/acceso/almacen.js";
import { INACTIVIDAD_MS, VIDA_MS, hashDeToken } from "../src/acceso/tokens.js";

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
const INICIO = Date.parse("2026-12-06T12:00:00Z");
let carpeta: string;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-almacen-"));
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

const archivo = (): string => join(carpeta, "dispositivos.json");

test("sin archivo empieza vacío", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  assert.deepEqual(almacen.activos(INICIO), []);
});

test("crea un dispositivo y guarda solo el hash del token, en un archivo 0600", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  const texto = await readFile(archivo(), "utf8");
  assert.equal(texto.includes(creado.token), false);
  assert.ok(texto.includes(hashDeToken(creado.token) ?? "x"));
  assert.equal((await stat(archivo())).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(carpeta), ["dispositivos.json"]);
  const otra = await AlmacenDeDispositivos.abrir(carpeta);
  assert.deepEqual(otra.activos(INICIO).map((dispositivo) => dispositivo.nombre), ["Móvil"]);
});

test("comprueba un token válido y uno desconocido", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  const valido = almacen.comprobar(creado.token, INICIO + HORA);
  assert.equal(valido.estado, "valido");
  assert.equal(almacen.comprobar(`s1.${"A".repeat(43)}`, INICIO).estado, "desconocido");
  assert.equal(almacen.comprobar("basura", INICIO).estado, "desconocido");
  assert.equal(almacen.comprobar(undefined, INICIO).estado, "desconocido");
});

test("caduca a los 30 días aunque se use", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  for (let dia = 1; dia < 30; dia += 1) await almacen.tocar(creado.dispositivo.id, INICIO + dia * DIA);
  assert.equal(almacen.comprobar(creado.token, INICIO + VIDA_MS - 1).estado, "valido");
  assert.equal(almacen.comprobar(creado.token, INICIO + VIDA_MS).estado, "caducado");
  assert.deepEqual(almacen.activos(INICIO + VIDA_MS), []);
});

test("caduca a los 7 días sin uso", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  assert.equal(almacen.comprobar(creado.token, INICIO + INACTIVIDAD_MS - 1).estado, "valido");
  assert.equal(almacen.comprobar(creado.token, INICIO + INACTIVIDAD_MS).estado, "caducado");
});

test("ultimoUso se escribe como mucho una vez por hora", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  const antes = await readFile(archivo(), "utf8");
  await almacen.tocar(creado.dispositivo.id, INICIO + HORA - 1);
  assert.equal(await readFile(archivo(), "utf8"), antes);
  await almacen.tocar(creado.dispositivo.id, INICIO + HORA);
  assert.notEqual(await readFile(archivo(), "utf8"), antes);
  assert.equal(almacen.activos(INICIO + HORA)[0]?.ultimoUso, INICIO + HORA);
});

test("revocar lo saca de los activos y el token deja de valer", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const creado = await almacen.crear("Móvil", INICIO);
  assert.ok(creado !== null);
  const revocado = await almacen.darDeBaja(creado.dispositivo.id, "revocado", INICIO + 1);
  assert.equal(revocado?.id, creado.dispositivo.id);
  assert.equal(almacen.comprobar(creado.token, INICIO + 2).estado, "revocado");
  assert.deepEqual(almacen.activos(INICIO + 2), []);
  assert.equal(await almacen.darDeBaja(creado.dispositivo.id, "revocado", INICIO + 3), null);
  const otra = await AlmacenDeDispositivos.abrir(carpeta);
  assert.equal(otra.comprobar(creado.token, INICIO + 4).estado, "revocado");
});

test("purga los dados de baja hace más de 30 días", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  const viejo = await almacen.crear("Viejo", INICIO);
  assert.ok(viejo !== null);
  await almacen.darDeBaja(viejo.dispositivo.id, "revocado", INICIO);
  await almacen.crear("Nuevo", INICIO + 31 * DIA);
  const texto = await readFile(archivo(), "utf8");
  assert.equal(texto.includes("Viejo"), false);
  assert.equal(almacen.comprobar(viejo.token, INICIO + 31 * DIA).estado, "desconocido");
});

test(`no admite más de ${MAXIMO_ACTIVOS} activos`, async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  for (let indice = 0; indice < MAXIMO_ACTIVOS; indice += 1) assert.ok((await almacen.crear(`d${indice}`, INICIO)) !== null);
  assert.equal(await almacen.crear("uno más", INICIO), null);
  assert.equal(almacen.activos(INICIO).length, MAXIMO_ACTIVOS);
});

test("escrituras a la vez no se pisan", async () => {
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  await Promise.all(Array.from({ length: 8 }, (_, indice) => almacen.crear(`d${indice}`, INICIO)));
  const otra = await AlmacenDeDispositivos.abrir(carpeta);
  assert.equal(otra.activos(INICIO).length, 8);
});

for (const [descripcion, contenido] of [
  ["que no es JSON", "{"],
  ["sin versión", JSON.stringify({ dispositivos: [] })],
  ["con un campo de más", JSON.stringify({ version: 1, dispositivos: [], extra: 1 })],
  [
    "con un hash malo",
    JSON.stringify({ version: 1, dispositivos: [{ id: "A".repeat(22), nombre: "x", hash: "zz", creado: 1, ultimoUso: 1, baja: null }] }),
  ],
  [
    "con ids repetidos",
    JSON.stringify({
      version: 1,
      dispositivos: ["a", "b"].map((letra) => ({ id: "A".repeat(22), nombre: "x", hash: letra.repeat(64), creado: 1, ultimoUso: 1, baja: null })),
    }),
  ],
  [
    "con un motivo de baja desconocido",
    JSON.stringify({ version: 1, dispositivos: [{ id: "A".repeat(22), nombre: "x", hash: "a".repeat(64), creado: 1, ultimoUso: 1, baja: { fecha: 1, motivo: "x" } }] }),
  ],
] as [string, string][]) {
  test(`un archivo ${descripcion} impide arrancar`, async () => {
    await writeFile(archivo(), contenido, { mode: 0o600 });
    await assert.rejects(AlmacenDeDispositivos.abrir(carpeta), (error: unknown) => {
      return error instanceof ErrorDeAlmacen && !error.message.includes(contenido.slice(0, 30));
    });
  });
}

test("no sigue un enlace en lugar del archivo", async () => {
  await writeFile(join(carpeta, "otro.json"), JSON.stringify({ version: 1, dispositivos: [] }));
  await symlink(join(carpeta, "otro.json"), archivo());
  await assert.rejects(AlmacenDeDispositivos.abrir(carpeta), ErrorDeAlmacen);
});

test("no acepta una carpeta que es un enlace", async () => {
  const real = join(carpeta, "real");
  await mkdir(real, { mode: 0o700 });
  await symlink(real, join(carpeta, "enlace"));
  await assert.rejects(AlmacenDeDispositivos.abrir(join(carpeta, "enlace")), ErrorDeAlmacen);
});

test("no acepta una carpeta que cualquiera puede escribir", async () => {
  const abierta = join(carpeta, "abierta");
  await mkdir(abierta);
  const { chmod } = await import("node:fs/promises");
  await chmod(abierta, 0o777);
  await assert.rejects(AlmacenDeDispositivos.abrir(abierta), ErrorDeAlmacen);
});

test("no acepta una carpeta que puede escribir el grupo", async () => {
  const abierta = join(carpeta, "grupo");
  await mkdir(abierta);
  const { chmod } = await import("node:fs/promises");
  await chmod(abierta, 0o770);
  await assert.rejects(AlmacenDeDispositivos.abrir(abierta), ErrorDeAlmacen);
});

test("no acepta una carpeta de otro usuario", async () => {
  const ajena = join(carpeta, "ajena");
  await mkdir(ajena, { mode: 0o700 });
  const { chown } = await import("node:fs/promises");
  await chown(ajena, 12345, 12345);
  await assert.rejects(AlmacenDeDispositivos.abrir(ajena), ErrorDeAlmacen);
});

test("al escribir recorta las bajas más antiguas para no pasar del tope de carga", async () => {
  const bajas = Array.from({ length: MAXIMO_GUARDADOS }, (_, indice) => ({
    id: `${String(indice).padStart(6, "0")}${"A".repeat(16)}`,
    nombre: `d${indice}`,
    hash: indice.toString(16).padStart(64, "0"),
    creado: INICIO + indice,
    ultimoUso: INICIO + indice,
    baja: { fecha: INICIO + indice, motivo: "revocado" },
  }));
  await writeFile(archivo(), JSON.stringify({ version: 1, dispositivos: bajas }), { mode: 0o600 });
  const almacen = await AlmacenDeDispositivos.abrir(carpeta);
  assert.ok((await almacen.crear("nuevo", INICIO + MAXIMO_GUARDADOS)) !== null);
  const guardados = JSON.parse(await readFile(archivo(), "utf8")).dispositivos as { nombre: string }[];
  assert.equal(guardados.length, MAXIMO_GUARDADOS);
  assert.equal(guardados.some((dispositivo) => dispositivo.nombre === "d0"), false);
  assert.ok(guardados.some((dispositivo) => dispositivo.nombre === "nuevo"));
  await AlmacenDeDispositivos.abrir(carpeta);
});
