import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { crearServidor } from "../src/servidor.js";
import type { AtenderTurno } from "../src/servidor.js";
import { CABECERA_FECHA, CABECERA_FIRMA, CABECERA_NONCE, firmarPeticion } from "../src/firma.js";

const { privateKey: privada, publicKey: publica } = generateKeyPairSync("ed25519");
const TOPE_NONCES = 5;
const LIMITE_CUERPO = 1024;
const arranque = Date.now();
let ahora = arranque;
let servidor: Server;
let puerto: number;
let carpeta: string;
let raizBoveda: string;

interface Respuesta {
  codigo: number;
  cabeceras: Record<string, string | string[] | undefined>;
  cuerpo: string;
}

function pedir(metodo: string, ruta: string, cabeceras: Record<string, string> = {}, cuerpo?: string): Promise<Respuesta> {
  return new Promise((resolver, rechazar) => {
    const peticion = request({ host: "127.0.0.1", port: puerto, method: metodo, path: ruta, headers: cabeceras }, (respuesta) => {
      let recibido = "";
      respuesta.setEncoding("utf8");
      respuesta.on("data", (trozo: string) => (recibido += trozo));
      respuesta.on("end", () => resolver({ codigo: respuesta.statusCode ?? 0, cabeceras: respuesta.headers, cuerpo: recibido }));
    });
    peticion.on("error", rechazar);
    if (cuerpo !== undefined) peticion.write(cuerpo);
    peticion.end();
  });
}

function firmadas(metodo: string, ruta: string, cuerpo = "", cambios: { fecha?: number } = {}): Record<string, string> {
  return firmarPeticion(privada, { metodo, ruta, cuerpo, fecha: cambios.fecha ?? ahora });
}

function pedirFirmada(metodo: string, ruta: string, cuerpo?: string): Promise<Respuesta> {
  const longitud: Record<string, string> = cuerpo === undefined ? {} : { "content-length": String(Buffer.byteLength(cuerpo)) };
  return pedir(metodo, ruta, { ...firmadas(metodo, ruta, cuerpo ?? ""), ...longitud }, cuerpo);
}

before(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "trantor-servidor-"));
  raizBoveda = join(carpeta, "boveda");
  for (const proyecto of ["Trantor", "agua", "Ñandú"]) await mkdir(join(raizBoveda, "01 Projects", proyecto), { recursive: true });
  servidor = crearServidor({ clavePublica: publica, raizBoveda, ahora: () => ahora, topeNonces: TOPE_NONCES, limiteCuerpo: LIMITE_CUERPO });
  await new Promise<void>((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  puerto = (servidor.address() as AddressInfo).port;
});

beforeEach(() => {
  ahora += 60_000;
});

after(async () => {
  servidor.closeAllConnections();
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
  await rm(carpeta, { recursive: true, force: true });
});

test("sin firma responde 401 y dice el esquema", async () => {
  const respuesta = await pedir("GET", "/salud");
  assert.equal(respuesta.codigo, 401);
  assert.equal(respuesta.cabeceras["www-authenticate"], "Trantor-Ed25519");
});

test("el antiguo Bearer ya no sirve", async () => {
  const respuesta = await pedir("GET", "/salud", { authorization: `Bearer ${"s".repeat(43)}` });
  assert.equal(respuesta.codigo, 401);
});

test("sin firma no dice si la ruta existe", async () => {
  const respuesta = await pedir("GET", "/no-existe");
  assert.equal(respuesta.codigo, 401);
});

test("con una petición firmada, /salud responde 204", async () => {
  const respuesta = await pedirFirmada("GET", "/salud");
  assert.equal(respuesta.codigo, 204);
});

test("la firma de otra clave responde 401", async () => {
  const otra = generateKeyPairSync("ed25519").privateKey;
  const respuesta = await pedir("GET", "/salud", firmarPeticion(otra, { metodo: "GET", ruta: "/salud", fecha: ahora }));
  assert.equal(respuesta.codigo, 401);
});

test("la firma de otra ruta responde 401", async () => {
  const respuesta = await pedir("GET", "/salud", firmadas("GET", "/otra"));
  assert.equal(respuesta.codigo, 401);
});

test("la firma de otro método responde 401", async () => {
  const respuesta = await pedir("GET", "/salud", firmadas("POST", "/salud"));
  assert.equal(respuesta.codigo, 401);
});

test("fuera de la ventana de 30 segundos responde 401", async () => {
  const antigua = await pedir("GET", "/salud", firmadas("GET", "/salud", "", { fecha: ahora - 30_001 }));
  const futura = await pedir("GET", "/salud", firmadas("GET", "/salud", "", { fecha: ahora + 30_001 }));
  const justa = await pedir("GET", "/salud", firmadas("GET", "/salud", "", { fecha: ahora - 30_000 }));
  assert.equal(antigua.codigo, 401);
  assert.equal(futura.codigo, 401);
  assert.equal(justa.codigo, 204);
});

test("una petición firmada antes de arrancar el servidor responde 401", async () => {
  const anterior = firmarPeticion(privada, { metodo: "GET", ruta: "/salud", fecha: arranque - 1 });
  const recien = crearServidor({ clavePublica: publica, raizBoveda, ahora: () => arranque + 1_000 });
  await new Promise<void>((resolver) => recien.listen(0, "127.0.0.1", resolver));
  const puertoOriginal = puerto;
  puerto = (recien.address() as AddressInfo).port;
  try {
    assert.equal((await pedir("GET", "/salud", anterior)).codigo, 401);
  } finally {
    puerto = puertoOriginal;
    recien.closeAllConnections();
    await new Promise<void>((resolver) => recien.close(() => resolver()));
  }
});

test("repetir una petición firmada responde 401", async () => {
  const cabeceras = firmadas("GET", "/salud");
  assert.equal((await pedir("GET", "/salud", cabeceras)).codigo, 204);
  assert.equal((await pedir("GET", "/salud", cabeceras)).codigo, 401);
});

test("cabeceras con otro formato responden 401", async () => {
  const buenas = firmadas("GET", "/salud");
  for (const [cabecera, valor] of [
    [CABECERA_FECHA, "12"],
    [CABECERA_NONCE, "corto"],
    [CABECERA_FIRMA, "x".repeat(85)],
  ] as const) {
    const respuesta = await pedir("GET", "/salud", { ...buenas, [cabecera]: valor });
    assert.equal(respuesta.codigo, 401, cabecera);
  }
});

test("un cuerpo que pasa del límite responde 413 sin firma válida que lo justifique", async () => {
  const cuerpo = "x".repeat(LIMITE_CUERPO + 1);
  const respuesta = await pedir("POST", "/salud", firmadas("POST", "/salud", cuerpo), cuerpo);
  assert.equal(respuesta.codigo, 413);
});

test("un cuerpo enviado por trozos que pasa del límite responde 413", async () => {
  const cuerpo = "x".repeat(LIMITE_CUERPO + 1);
  const respuesta = await pedir("POST", "/salud", { ...firmadas("POST", "/salud", cuerpo), "transfer-encoding": "chunked" }, cuerpo);
  assert.equal(respuesta.codigo, 413);
});

test("con una petición firmada, otra ruta responde 404", async () => {
  assert.equal((await pedirFirmada("GET", "/otra")).codigo, 404);
});

test("una consulta no cambia la ruta", async () => {
  assert.equal((await pedirFirmada("GET", "/salud?x=1")).codigo, 404);
});

test("con una petición firmada, POST /salud responde 405", async () => {
  const respuesta = await pedirFirmada("POST", "/salud");
  assert.equal(respuesta.codigo, 405);
  assert.equal(respuesta.cabeceras.allow, "GET");
});

test("/salud con cuerpo firmado responde 413", async () => {
  assert.equal((await pedirFirmada("GET", "/salud", "hola")).codigo, 413);
});

test("con la caché de nonces llena responde 503 sin expulsar ninguno", async () => {
  const usadas = [];
  for (let numero = 0; numero < TOPE_NONCES; numero += 1) {
    const cabeceras = firmadas("GET", "/salud");
    usadas.push(cabeceras);
    assert.equal((await pedir("GET", "/salud", cabeceras)).codigo, 204);
  }
  assert.equal((await pedirFirmada("GET", "/salud")).codigo, 503);
  assert.equal((await pedir("GET", "/salud", usadas[0] ?? {})).codigo, 401);
  ahora += 30_001;
  assert.equal((await pedirFirmada("GET", "/salud")).codigo, 204);
});

test("con una petición firmada, /proyectos responde la lista en JSON", async () => {
  const respuesta = await pedirFirmada("GET", "/proyectos");
  assert.equal(respuesta.codigo, 200);
  assert.equal(respuesta.cabeceras["content-type"], "application/json; charset=utf-8");
  assert.equal(respuesta.cabeceras["cache-control"], "no-store");
  assert.equal(respuesta.cabeceras["content-length"], String(Buffer.byteLength(respuesta.cuerpo)));
  assert.equal(respuesta.cuerpo, JSON.stringify({ proyectos: ["agua", "Ñandú", "Trantor"], truncada: false }));
});

test("sin firma, /proyectos responde 401", async () => {
  const respuesta = await pedir("GET", "/proyectos");
  assert.equal(respuesta.codigo, 401);
  assert.equal(respuesta.cuerpo, "");
});

test("con una petición firmada, POST /proyectos responde 405", async () => {
  const respuesta = await pedirFirmada("POST", "/proyectos");
  assert.equal(respuesta.codigo, 405);
  assert.equal(respuesta.cabeceras.allow, "GET");
});

test("/proyectos con cuerpo firmado responde 413", async () => {
  assert.equal((await pedirFirmada("GET", "/proyectos", "hola")).codigo, 413);
});

test("una consulta no cambia la ruta de /proyectos", async () => {
  assert.equal((await pedirFirmada("GET", "/proyectos?todo=1")).codigo, 404);
});

test("sin bóveda, /proyectos responde 503 sin cuerpo", async () => {
  const sinBoveda = crearServidor({ clavePublica: publica, raizBoveda: join(carpeta, "no-existe"), ahora: () => ahora });
  await new Promise<void>((resolver) => sinBoveda.listen(0, "127.0.0.1", resolver));
  const puertoOriginal = puerto;
  puerto = (sinBoveda.address() as AddressInfo).port;
  try {
    const respuesta = await pedirFirmada("GET", "/proyectos");
    assert.equal(respuesta.codigo, 503);
    assert.equal(respuesta.cuerpo, "");
    assert.equal(respuesta.cabeceras["content-length"], "0");
  } finally {
    puerto = puertoOriginal;
    sinBoveda.closeAllConnections();
    await new Promise<void>((resolver) => sinBoveda.close(() => resolver()));
  }
});

const PETICION_TURNO = {
  id: "3f2b8c1e-9a4d-4c7e-8f1a-2b3c4d5e6f70",
  dispositivo: "AbCdEfGhIjKlMnOpQrSt_-",
  proyecto: null,
  texto: "apunta una idea",
  origen: "texto",
};

async function conTurno(turno: AtenderTurno, prueba: () => Promise<void>): Promise<void> {
  const conManejador = crearServidor({ clavePublica: publica, raizBoveda, ahora: () => ahora, turno });
  await new Promise<void>((resolver) => conManejador.listen(0, "127.0.0.1", resolver));
  const puertoOriginal = puerto;
  puerto = (conManejador.address() as AddressInfo).port;
  try {
    await prueba();
  } finally {
    puerto = puertoOriginal;
    conManejador.closeAllConnections();
    await new Promise<void>((resolver) => conManejador.close(() => resolver()));
  }
}

test("POST /turno firmado con cuerpo llega al orquestador y responde JSON", async () => {
  const recibidas: unknown[] = [];
  await conTurno(
    async (peticion) => {
      recibidas.push(peticion);
      return { codigo: 200, respuesta: { texto: "Hecho.", archivos: ["00 Inbox/a.md"], aviso: null } };
    },
    async () => {
      const respuesta = await pedirFirmada("POST", "/turno", JSON.stringify(PETICION_TURNO));
      assert.equal(respuesta.codigo, 200);
      assert.equal(respuesta.cabeceras["content-type"], "application/json; charset=utf-8");
      assert.deepEqual(JSON.parse(respuesta.cuerpo), { texto: "Hecho.", archivos: ["00 Inbox/a.md"], aviso: null });
    },
  );
  assert.deepEqual(recibidas, [PETICION_TURNO]);
});

test("POST /turno con la firma de otro cuerpo responde 401", async () => {
  let llamadas = 0;
  await conTurno(
    async () => {
      llamadas += 1;
      return { codigo: 200 };
    },
    async () => {
      const cuerpo = JSON.stringify(PETICION_TURNO);
      const otro = JSON.stringify({ ...PETICION_TURNO, texto: "otra cosa" });
      const respuesta = await pedir("POST", "/turno", { ...firmadas("POST", "/turno", otro), "content-length": String(Buffer.byteLength(cuerpo)) }, cuerpo);
      assert.equal(respuesta.codigo, 401);
    },
  );
  assert.equal(llamadas, 0);
});

test("POST /turno con un cuerpo inválido responde 422 sin cuerpo", async () => {
  await conTurno(
    async () => ({ codigo: 200 }),
    async () => {
      for (const cuerpo of ["", "{", JSON.stringify({ ...PETICION_TURNO, texto: "" }), JSON.stringify({ ...PETICION_TURNO, extra: 1 })]) {
        const respuesta = await pedirFirmada("POST", "/turno", cuerpo);
        assert.equal(respuesta.codigo, 422, cuerpo);
        assert.equal(respuesta.cuerpo, "");
      }
    },
  );
});

test("POST /turno de más de 8 KiB responde 413", async () => {
  await conTurno(
    async () => ({ codigo: 200 }),
    async () => {
      const servidorGrande = JSON.stringify({ ...PETICION_TURNO, texto: "a".repeat(9000) });
      assert.equal((await pedirFirmada("POST", "/turno", servidorGrande)).codigo, 413);
    },
  );
});

test("POST /turno pasa los códigos del orquestador sin cuerpo", async () => {
  for (const codigo of [409, 422, 429, 502, 503, 504]) {
    await conTurno(
      async () => ({ codigo }),
      async () => {
        const respuesta = await pedirFirmada("POST", "/turno", JSON.stringify(PETICION_TURNO));
        assert.equal(respuesta.codigo, codigo);
        assert.equal(respuesta.cuerpo, "");
      },
    );
  }
});

test("POST /turno sin orquestador responde 503", async () => {
  assert.equal((await pedirFirmada("POST", "/turno", JSON.stringify(PETICION_TURNO))).codigo, 503);
});

test("GET /turno responde 405", async () => {
  const respuesta = await pedirFirmada("GET", "/turno");
  assert.equal(respuesta.codigo, 405);
  assert.equal(respuesta.cabeceras.allow, "POST");
});

test("si la web corta la conexión, el orquestador recibe la cancelación", async () => {
  let cancelado = false;
  let empezado: () => void = () => undefined;
  const haEmpezado = new Promise<void>((resolver) => (empezado = resolver));
  await conTurno(
    (_peticion, senal) =>
      new Promise((resolver) => {
        empezado();
        senal.addEventListener("abort", () => {
          cancelado = true;
          resolver({ codigo: 200 });
        });
      }),
    async () => {
      const cuerpo = JSON.stringify(PETICION_TURNO);
      const peticion = request({
        host: "127.0.0.1",
        port: puerto,
        method: "POST",
        path: "/turno",
        headers: { ...firmadas("POST", "/turno", cuerpo), "content-length": String(Buffer.byteLength(cuerpo)) },
      });
      peticion.on("error", () => undefined);
      peticion.end(cuerpo);
      await haEmpezado;
      peticion.destroy();
      for (let intento = 0; intento < 100 && !cancelado; intento += 1) await new Promise((resolver) => setTimeout(resolver, 10));
    },
  );
  assert.equal(cancelado, true);
});
