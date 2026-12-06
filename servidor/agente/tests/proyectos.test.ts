import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CARPETA_PROYECTOS,
  MAXIMO_BYTES,
  MAXIMO_LEIDAS,
  MAXIMO_PROYECTOS,
  listarProyectos,
  nombreDeProyectoValido,
} from "../src/proyectos.js";

let base: string;
let contador = 0;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor-proyectos-"));
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

async function nuevaBoveda(): Promise<{ raiz: string; proyectos: string }> {
  contador += 1;
  const raiz = join(base, `boveda-${contador}`);
  const proyectos = join(raiz, CARPETA_PROYECTOS);
  await mkdir(proyectos, { recursive: true });
  return { raiz, proyectos };
}

async function carpetas(padre: string, nombres: string[]): Promise<void> {
  await Promise.all(nombres.map((nombre) => mkdir(join(padre, nombre))));
}

for (const nombre of ["Trantor", "Ágora", "Casa 2027", "a.b_c-d", "가", "x".repeat(60), "9"]) {
  test(`acepta el nombre de proyecto ${JSON.stringify(nombre)}`, () => {
    assert.equal(nombreDeProyectoValido(nombre), true);
  });
}

for (const nombre of ["", ".oculto", "-guion", " espacio", "a/b", "a\\b", "..", "a..b", "termina ", "termina.", "x".repeat(61), "con\nsalto", "cohete 🚀", "a,b", "Ágora"]) {
  test(`rechaza el nombre de proyecto ${JSON.stringify(nombre)}`, () => {
    assert.equal(nombreDeProyectoValido(nombre), false);
  });
}

test("lista solo carpetas reales de 01 Projects con nombres válidos", async () => {
  const { raiz, proyectos } = await nuevaBoveda();
  await carpetas(proyectos, ["Trantor", ".oculto", "termina.", "가", "가"]);
  await writeFile(join(proyectos, "Nota"), "no es una carpeta");
  await mkdir(join(raiz, "02 Areas", "Fuera"), { recursive: true });
  await symlink(join(raiz, "02 Areas", "Fuera"), join(proyectos, "Enlace"), "dir");
  assert.deepEqual(await listarProyectos(raiz), { proyectos: ["Trantor", "가"], truncada: false });
});

test("los nombres no se reescriben: uno en NFD no aparece en NFC", async () => {
  const { raiz, proyectos } = await nuevaBoveda();
  await carpetas(proyectos, ["가"]);
  assert.deepEqual(await listarProyectos(raiz), { proyectos: [], truncada: false });
});

test("ordena en español", async () => {
  const { raiz, proyectos } = await nuevaBoveda();
  await carpetas(proyectos, ["zeta", "ñu", "Ñandú", "Nube", "agua", "Ágora"]);
  assert.deepEqual(await listarProyectos(raiz), { proyectos: ["Ágora", "agua", "Nube", "Ñandú", "ñu", "zeta"], truncada: false });
});

test("sin proyectos devuelve una lista vacía", async () => {
  const { raiz } = await nuevaBoveda();
  assert.deepEqual(await listarProyectos(raiz), { proyectos: [], truncada: false });
});

test(`devuelve ${MAXIMO_PROYECTOS} como mucho y avisa de que está truncada`, async () => {
  const exacta = await nuevaBoveda();
  const nombres = Array.from({ length: MAXIMO_PROYECTOS + 1 }, (_, numero) => `p${String(numero).padStart(3, "0")}`);
  await carpetas(exacta.proyectos, nombres.slice(0, MAXIMO_PROYECTOS));
  const completa = await listarProyectos(exacta.raiz);
  assert.equal(completa?.proyectos.length, MAXIMO_PROYECTOS);
  assert.equal(completa?.truncada, false);

  const larga = await nuevaBoveda();
  await carpetas(larga.proyectos, nombres);
  const truncada = await listarProyectos(larga.raiz);
  assert.deepEqual(truncada?.proyectos, nombres.slice(0, MAXIMO_PROYECTOS));
  assert.equal(truncada?.truncada, true);
});

test(`lee ${MAXIMO_LEIDAS} entradas como mucho`, async () => {
  const justa = await nuevaBoveda();
  await Promise.all(Array.from({ length: MAXIMO_LEIDAS }, (_, numero) => writeFile(join(justa.proyectos, `n${numero}`), "")));
  assert.deepEqual(await listarProyectos(justa.raiz), { proyectos: [], truncada: false });

  await writeFile(join(justa.proyectos, "otra"), "");
  assert.deepEqual(await listarProyectos(justa.raiz), { proyectos: [], truncada: true });
});

test(`el JSON no pasa de ${MAXIMO_BYTES} bytes`, async () => {
  const { raiz, proyectos } = await nuevaBoveda();
  const nombres = Array.from({ length: 100 }, (_, numero) => `${String(numero).padStart(3, "0")}${"𠀀".repeat(57)}`);
  await carpetas(proyectos, nombres);
  const lista = await listarProyectos(raiz);
  assert.ok(lista);
  assert.equal(lista.truncada, true);
  assert.ok(Buffer.byteLength(JSON.stringify(lista)) <= MAXIMO_BYTES);
  assert.ok(lista.proyectos.length > 0 && lista.proyectos.length < nombres.length);
  assert.deepEqual(lista.proyectos, nombres.slice(0, lista.proyectos.length));
  const conUnaMas = { proyectos: nombres.slice(0, lista.proyectos.length + 1), truncada: true };
  assert.ok(Buffer.byteLength(JSON.stringify(conUnaMas)) > MAXIMO_BYTES);
});

test("sin bóveda no hay lista", async () => {
  assert.equal(await listarProyectos(join(base, "no-existe")), null);
});

test("sin 01 Projects no hay lista", async () => {
  const raiz = join(base, "sin-proyectos");
  await mkdir(join(raiz, "02 Areas"), { recursive: true });
  assert.equal(await listarProyectos(raiz), null);
});

test("si 01 Projects es un archivo no hay lista", async () => {
  const raiz = join(base, "proyectos-archivo");
  await mkdir(raiz, { recursive: true });
  await writeFile(join(raiz, CARPETA_PROYECTOS), "");
  assert.equal(await listarProyectos(raiz), null);
});

test("si 01 Projects es un enlace no hay lista", async () => {
  const { raiz: otra } = await nuevaBoveda();
  const raiz = join(base, "proyectos-enlace");
  await mkdir(raiz, { recursive: true });
  await symlink(join(otra, CARPETA_PROYECTOS), join(raiz, CARPETA_PROYECTOS), "dir");
  assert.equal(await listarProyectos(raiz), null);
});

test("si la bóveda es un enlace no hay lista", async () => {
  const { raiz: otra } = await nuevaBoveda();
  const raiz = join(base, "boveda-enlace");
  await symlink(otra, raiz, "dir");
  assert.equal(await listarProyectos(raiz), null);
});
