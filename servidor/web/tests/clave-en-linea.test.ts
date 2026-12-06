import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createPrivateKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leerClavePublica } from "../../agente/src/firma.js";
import { clavePrivadaEnLinea, ejecutarClaveEnLinea, leerClavePrivada } from "../src/clave-privada.js";
import type { Salidas } from "../src/clave-privada.js";

const HERRAMIENTA = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "herramientas", "clave-en-linea.js");
const LINEA = /^[A-Za-z0-9_-]{64}$/;
let carpeta: string;

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "clave-en-linea-"));
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

interface Captura extends Salidas {
  salida: string;
  avisos: string;
}

function captura(esTerminal: boolean): Captura {
  const resultado: Captura = {
    esTerminal,
    salida: "",
    avisos: "",
    escribir: (texto) => {
      resultado.salida += texto;
    },
    avisar: (texto) => {
      resultado.avisos += texto;
    },
  };
  return resultado;
}

function firmaYVerifica(privada: string, publica: string): boolean {
  const mensaje = Buffer.from("trantor");
  return verify(null, mensaje, leerClavePublica(publica), sign(null, mensaje, leerClavePrivada(privada)));
}

test("la clave en línea es PKCS8 DER en base64url y se vuelve a leer", () => {
  const { privateKey } = generateKeyPairSync("ed25519");
  const linea = clavePrivadaEnLinea(privateKey);
  assert.match(linea, LINEA);
  assert.equal(leerClavePrivada(linea).export({ format: "der", type: "pkcs8" }).toString("base64url"), linea);
});

test("convierte un PEM existente: la privada por stdout y la pública por stderr", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const ruta = join(carpeta, "web.pem");
  await writeFile(ruta, privateKey.export({ type: "pkcs8", format: "pem" }));
  const salidas = captura(false);
  assert.equal(await ejecutarClaveEnLinea([ruta], salidas), 0);
  const privada = salidas.salida.trimEnd();
  assert.match(privada, LINEA);
  assert.equal(salidas.salida, `${privada}\n`);
  const publica = publicKey.export({ format: "jwk" }).x ?? "";
  assert.ok(salidas.avisos.includes(publica));
  assert.equal(salidas.avisos.includes(privada), false);
  assert.ok(firmaYVerifica(privada, publica));
});

test("genera un par: la privada solo por stdout y la pública por stderr", async () => {
  const salidas = captura(false);
  assert.equal(await ejecutarClaveEnLinea(["--generar"], salidas), 0);
  const privada = salidas.salida.trimEnd();
  assert.match(privada, LINEA);
  const publica = /\b([A-Za-z0-9_-]{43})\b/.exec(salidas.avisos)?.[1] ?? "";
  assert.ok(firmaYVerifica(privada, publica));
  assert.equal(salidas.avisos.includes(privada), false);
});

test("genera un par y deja la pública en un archivo nuevo", async () => {
  const ruta = join(carpeta, "publica.txt");
  const salidas = captura(false);
  assert.equal(await ejecutarClaveEnLinea(["--generar", "--publica", ruta], salidas), 0);
  const publica = (await readFile(ruta, "utf8")).trimEnd();
  assert.match(publica, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(firmaYVerifica(salidas.salida.trimEnd(), publica));
});

test("no sobrescribe el archivo de la pública y entonces no escribe la privada", async () => {
  const ruta = join(carpeta, "publica.txt");
  await writeFile(ruta, "anterior");
  const salidas = captura(false);
  assert.notEqual(await ejecutarClaveEnLinea(["--generar", "--publica", ruta], salidas), 0);
  assert.equal(salidas.salida, "");
  assert.equal(await readFile(ruta, "utf8"), "anterior");
});

for (const argumentos of [["--generar"], ["web.pem"]]) {
  test(`si stdout es una terminal se niega a escribir la privada (${argumentos.join(" ")})`, async () => {
    const ruta = join(carpeta, "web.pem");
    await writeFile(ruta, generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }));
    const salidas = captura(true);
    const codigo = await ejecutarClaveEnLinea(argumentos.map((argumento) => (argumento === "web.pem" ? ruta : argumento)), salidas);
    assert.notEqual(codigo, 0);
    assert.equal(salidas.salida, "");
    assert.match(salidas.avisos, /terminal/);
  });
}

test("rechaza un PEM que no es Ed25519 sin enseñarlo", async () => {
  const ruta = join(carpeta, "rsa.pem");
  const pem = generateKeyPairSync("x25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  await writeFile(ruta, pem);
  const salidas = captura(false);
  assert.equal(await ejecutarClaveEnLinea([ruta], salidas), 65);
  assert.equal(salidas.salida, "");
  assert.equal(salidas.avisos.includes(pem.split("\n")[1] ?? "x"), false);
});

test("sin argumentos explica el uso", async () => {
  const salidas = captura(false);
  assert.equal(await ejecutarClaveEnLinea([], salidas), 64);
  assert.match(salidas.avisos, /uso:/);
});

test("el ejecutable por tubería escribe la privada en stdout y nada más", async () => {
  const resultado = spawnSync(process.execPath, [HERRAMIENTA, "--generar"], { encoding: "utf8" });
  assert.equal(resultado.status, 0);
  assert.match(resultado.stdout, /^[A-Za-z0-9_-]{64}\n$/);
  assert.ok(createPrivateKey({ key: Buffer.from(resultado.stdout.trim(), "base64url"), format: "der", type: "pkcs8" }));
  assert.match(resultado.stderr, /[A-Za-z0-9_-]{43}/);
  assert.equal(resultado.stderr.includes(resultado.stdout.trim()), false);
});
