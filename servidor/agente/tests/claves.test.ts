import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generarClaves } from "../src/herramientas/claves.js";
import { firmarPeticion, leerClavePublica, verificarFirma, CABECERA_FECHA, CABECERA_FIRMA, CABECERA_NONCE } from "../src/firma.js";

let carpeta: string;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "claves-"));
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

test("guarda la privada en un archivo 0600 y devuelve la pública, que verifica sus firmas", async () => {
  const ruta = join(carpeta, "web.pem");
  const publica = generarClaves(ruta);
  assert.match(publica, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await stat(ruta)).mode & 0o777, 0o600);
  const privada = createPrivateKey(await readFile(ruta, "utf8"));
  const cabeceras = firmarPeticion(privada, { metodo: "GET", ruta: "/salud" });
  const valida = verificarFirma(leerClavePublica(publica), {
    metodo: "GET",
    ruta: "/salud",
    cuerpo: Buffer.alloc(0),
    fecha: Number(cabeceras[CABECERA_FECHA]),
    nonce: cabeceras[CABECERA_NONCE] ?? "",
    firma: cabeceras[CABECERA_FIRMA] ?? "",
  });
  assert.equal(valida, true);
});

test("no sobrescribe una clave que ya existe", async () => {
  const ruta = join(carpeta, "web.pem");
  await writeFile(ruta, "anterior");
  assert.throws(() => generarClaves(ruta));
  assert.equal(await readFile(ruta, "utf8"), "anterior");
});
