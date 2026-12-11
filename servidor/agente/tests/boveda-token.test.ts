import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chmod, lstat, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { leerTokenDeLectura } from "../src/boveda/token.js";

const TOKEN = "github_pat_11AAAAAAA0abcdefghijklmnop_qrstuvwxyz0123456789";
const UID = process.getuid?.() ?? 0;
let base: string;
let contador = 0;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor token "));
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

async function plantar(contenido: string, modo = 0o400): Promise<string> {
  contador += 1;
  const ruta = join(base, `token-${contador}`);
  await writeFile(ruta, contenido, { mode: 0o600 });
  await chmod(ruta, modo);
  return ruta;
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await lstat(ruta);
    return true;
  } catch {
    return false;
  }
}

test("lee un token válido, lo devuelve y borra el archivo", async () => {
  const ruta = await plantar(TOKEN);
  assert.deepEqual(await leerTokenDeLectura(ruta, UID), { token: TOKEN, motivo: null });
  assert.equal(await existe(ruta), false);
});

test("acepta el modo 0600", async () => {
  const ruta = await plantar(TOKEN, 0o600);
  assert.equal((await leerTokenDeLectura(ruta, UID)).token, TOKEN);
});

test("sin archivo no hay token", async () => {
  assert.deepEqual(await leerTokenDeLectura(join(base, "no-existe"), UID), { token: null, motivo: "ausente" });
});

test("rechaza un enlace, lo borra y no toca su destino", async () => {
  const destino = await plantar(TOKEN, 0o600);
  const enlace = join(base, "enlace");
  await symlink(destino, enlace);
  assert.deepEqual(await leerTokenDeLectura(enlace, UID), { token: null, motivo: "no-es-archivo" });
  assert.equal(await existe(enlace), false);
  assert.equal(await readFile(destino, "utf8"), TOKEN);
});

test("rechaza un archivo de otro dueño y lo borra", async () => {
  const ruta = await plantar(TOKEN);
  assert.deepEqual(await leerTokenDeLectura(ruta, UID + 1), { token: null, motivo: "duenio" });
  assert.equal(await existe(ruta), false);
});

for (const modo of [0o644, 0o440, 0o700, 0o604]) {
  test(`rechaza el modo ${modo.toString(8)} y borra el archivo`, async () => {
    const ruta = await plantar(TOKEN, modo);
    assert.deepEqual(await leerTokenDeLectura(ruta, UID), { token: null, motivo: "modo" });
    assert.equal(await existe(ruta), false);
  });
}

test("rechaza un archivo de más de 256 bytes", async () => {
  const ruta = await plantar(`github_pat_${"a".repeat(250)}`);
  assert.deepEqual(await leerTokenDeLectura(ruta, UID), { token: null, motivo: "tamanio" });
  assert.equal(await existe(ruta), false);
});

for (const malo of ["", "ghp_abcdefghijklmnopqrstuvwxyz0123456789", `${TOKEN}\n`, `${TOKEN} x`, "github_pat_", `github_pat_abc-def`]) {
  test(`rechaza el formato ${JSON.stringify(malo.slice(0, 20))} sin enseñar el valor`, async () => {
    const ruta = await plantar(malo);
    const lectura = await leerTokenDeLectura(ruta, UID);
    assert.deepEqual(lectura, { token: null, motivo: "formato" });
    assert.equal(await existe(ruta), false);
  });
}
