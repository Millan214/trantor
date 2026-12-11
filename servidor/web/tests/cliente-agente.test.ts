import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { CABECERA_FECHA, CABECERA_FIRMA, CABECERA_NONCE, verificarFirma } from "../../agente/src/firma.js";
import type { PeticionDeTurno } from "../../agente/src/turno/protocolo.js";
import { ErrorDelAgente, crearClienteAgente } from "../src/cliente-agente.js";
import type { FalloDelAgente } from "../src/cliente-agente.js";

const { privateKey: privada, publicKey: publica } = generateKeyPairSync("ed25519");
type Atender = (peticion: IncomingMessage, respuesta: ServerResponse) => void;
let atender: Atender;
let servidor: Server;
let url: string;
let firmasValidas: boolean[];
let cuerpos: Buffer[];
let cerradas: number;

function json(respuesta: ServerResponse, codigo: number, datos: unknown): void {
  const cuerpo = Buffer.from(typeof datos === "string" ? datos : JSON.stringify(datos));
  respuesta.writeHead(codigo, { "content-type": "application/json; charset=utf-8", "content-length": String(cuerpo.length) });
  respuesta.end(cuerpo);
}

before(async () => {
  servidor = createServer((peticion, respuesta) => {
    const trozos: Buffer[] = [];
    peticion.on("data", (trozo: Buffer) => trozos.push(trozo));
    peticion.on("end", () => {
      const cuerpo = Buffer.concat(trozos);
      cuerpos.push(cuerpo);
      firmasValidas.push(
        verificarFirma(publica, {
          metodo: peticion.method ?? "",
          ruta: peticion.url ?? "",
          cuerpo,
          fecha: Number(peticion.headers[CABECERA_FECHA]),
          nonce: String(peticion.headers[CABECERA_NONCE]),
          firma: String(peticion.headers[CABECERA_FIRMA]),
        }),
      );
      respuesta.on("close", () => {
        if (!respuesta.writableFinished) cerradas += 1;
      });
      atender(peticion, respuesta);
    });
  });
  await new Promise<void>((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

beforeEach(() => {
  firmasValidas = [];
  cuerpos = [];
  cerradas = 0;
});

after(async () => {
  servidor.closeAllConnections();
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
});

function cliente(cambios: { plazoMs?: number; plazoTurnoMs?: number } = {}) {
  return crearClienteAgente({ url, clavePrivada: privada, ...cambios });
}

const PETICION: PeticionDeTurno = {
  id: "0b6e2f4c-1d2a-4c3b-9e8f-7a6b5c4d3e2f",
  dispositivo: "AbCdEfGhIjKlMnOpQrStUv",
  proyecto: "agua",
  texto: "Guarda en el inbox: comprar ñame.",
  origen: "voz",
};

const RESPUESTA = { texto: "Hecho, lo he apuntado.", archivos: ["00 Inbox/ñame.md"], aviso: null };

function esperar(ms: number): Promise<void> {
  return new Promise((resolver) => setTimeout(resolver, ms));
}

async function falla(promesa: Promise<unknown>, fallo: FalloDelAgente): Promise<void> {
  await assert.rejects(promesa, (error: unknown) => error instanceof ErrorDelAgente && error.fallo === fallo);
}

test("salud firma la petición y acepta un 204", async () => {
  atender = (_peticion, respuesta) => {
    respuesta.writeHead(204);
    respuesta.end();
  };
  await cliente().salud();
  assert.deepEqual(firmasValidas, [true]);
});

test("proyectos firma GET /proyectos y devuelve la lista validada", async () => {
  let ruta = "";
  atender = (peticion, respuesta) => {
    ruta = `${peticion.method} ${peticion.url}`;
    json(respuesta, 200, { proyectos: ["agua", "Trantor", "Ñandú"], truncada: false });
  };
  assert.deepEqual(await cliente().proyectos(), { proyectos: ["agua", "Trantor", "Ñandú"], truncada: false });
  assert.equal(ruta, "GET /proyectos");
  assert.deepEqual(firmasValidas, [true]);
});

test("un 404 del agente es «ausente»", async () => {
  atender = (_peticion, respuesta) => {
    respuesta.writeHead(404);
    respuesta.end();
  };
  await falla(cliente().proyectos(), "ausente");
});

test("un 401 del agente es «no-autorizada»", async () => {
  atender = (_peticion, respuesta) => {
    respuesta.writeHead(401);
    respuesta.end();
  };
  await falla(cliente().proyectos(), "no-autorizada");
});

test("un 503 del agente es «no-disponible»", async () => {
  atender = (_peticion, respuesta) => {
    respuesta.writeHead(503);
    respuesta.end();
  };
  await falla(cliente().proyectos(), "no-disponible");
});

test("no sigue redirecciones", async () => {
  let peticiones = 0;
  atender = (_peticion, respuesta) => {
    peticiones += 1;
    respuesta.writeHead(302, { location: "/salud" });
    respuesta.end();
  };
  await falla(cliente().proyectos(), "respuesta");
  assert.equal(peticiones, 1);
});

test("si el agente no responde en el plazo, «tiempo»", async () => {
  atender = () => undefined;
  await falla(cliente({ plazoMs: 100 }).proyectos(), "tiempo");
});

test("si no hay nadie escuchando, «no-disponible»", async () => {
  const otro = crearClienteAgente({ url: "http://127.0.0.1:1", clavePrivada: privada });
  await falla(otro.salud(), "no-disponible");
});

test("una respuesta de más de 16 KiB se corta", async () => {
  atender = (_peticion, respuesta) => json(respuesta, 200, { proyectos: ["a".repeat(17 * 1024)], truncada: false });
  await falla(cliente().proyectos(), "demasiado-grande");
});

test("una respuesta de más de 16 KiB sin content-length también se corta", async () => {
  atender = (_peticion, respuesta) => {
    respuesta.writeHead(200, { "content-type": "application/json" });
    respuesta.write(`{"proyectos":["${"a".repeat(10 * 1024)}`);
    respuesta.end(`${"a".repeat(10 * 1024)}"],"truncada":false}`);
  };
  await falla(cliente().proyectos(), "demasiado-grande");
});

for (const [descripcion, cuerpo] of [
  ["sin JSON", "hola"],
  ["sin proyectos", { truncada: false }],
  ["con campos de más", { proyectos: [], truncada: false, orden: "rm -rf" }],
  ["con un nombre no válido", { proyectos: ["../etc"], truncada: false }],
  ["con un nombre oculto", { proyectos: [".git"], truncada: false }],
  ["con un nombre no NFC", { proyectos: ["Ñandú".normalize("NFD")], truncada: false }],
  ["con un nombre que no es texto", { proyectos: [42], truncada: false }],
  ["con nombres repetidos", { proyectos: ["agua", "agua"], truncada: false }],
  ["con más de 200 proyectos", { proyectos: Array.from({ length: 201 }, (_, indice) => `p${indice}`), truncada: true }],
  ["con truncada que no es booleana", { proyectos: [], truncada: "no" }],
]) {
  test(`una lista ${descripcion} se rechaza`, async () => {
    atender = (_peticion, respuesta) => json(respuesta, 200, cuerpo);
    await falla(cliente().proyectos(), "respuesta");
  });
}

test("salud con un 200 en vez de 204 es una respuesta inesperada", async () => {
  atender = (_peticion, respuesta) => json(respuesta, 200, {});
  await falla(cliente().salud(), "respuesta");
});

test("turno firma POST /turno con el cuerpo y devuelve la respuesta validada", async () => {
  let ruta = "";
  let tipo = "";
  atender = (peticion, respuesta) => {
    ruta = `${peticion.method} ${peticion.url}`;
    tipo = String(peticion.headers["content-type"]);
    json(respuesta, 200, RESPUESTA);
  };
  assert.deepEqual(await cliente().turno(PETICION, new AbortController().signal), RESPUESTA);
  assert.equal(ruta, "POST /turno");
  assert.match(tipo, /^application\/json/);
  assert.deepEqual(firmasValidas, [true]);
  assert.deepEqual(JSON.parse(cuerpos[0]?.toString("utf8") ?? ""), PETICION);
});

test("turno manda solo las claves de la petición", async () => {
  atender = (_peticion, respuesta) => json(respuesta, 200, RESPUESTA);
  const conDeMas = { ...PETICION, orden: "rm -rf" } as PeticionDeTurno;
  await cliente().turno(conDeMas, new AbortController().signal);
  assert.deepEqual(Object.keys(JSON.parse(cuerpos[0]?.toString("utf8") ?? "{}")).sort(), ["dispositivo", "id", "origen", "proyecto", "texto"]);
});

for (const [codigo, fallo] of [
  [401, "no-autorizada"],
  [404, "ausente"],
  [409, "ocupado"],
  [422, "invalida"],
  [429, "tope"],
  [502, "fallo"],
  [503, "no-disponible"],
  [504, "tiempo"],
  [500, "respuesta"],
] as const) {
  test(`turno con un ${codigo} del agente es «${fallo}»`, async () => {
    atender = (_peticion, respuesta) => {
      respuesta.writeHead(codigo);
      respuesta.end();
    };
    await falla(cliente().turno(PETICION, new AbortController().signal), fallo);
  });
}

test("turno usa su propio plazo, más largo que el de las consultas", async () => {
  atender = (_peticion, respuesta) => {
    setTimeout(() => json(respuesta, 200, RESPUESTA), 150);
  };
  assert.deepEqual(await cliente({ plazoMs: 50, plazoTurnoMs: 1000 }).turno(PETICION, new AbortController().signal), RESPUESTA);
});

test("turno sin respuesta en su plazo es «tiempo» y corta la conexión", async () => {
  atender = () => undefined;
  await falla(cliente({ plazoTurnoMs: 100 }).turno(PETICION, new AbortController().signal), "tiempo");
  await esperar(50);
  assert.equal(cerradas, 1);
});

test("turno cancelado corta la conexión con el agente", async () => {
  const control = new AbortController();
  atender = () => {
    control.abort();
  };
  await falla(cliente().turno(PETICION, control.signal), "cancelado");
  await esperar(50);
  assert.equal(cerradas, 1);
});

test("turno con la señal ya cancelada no llama al agente", async () => {
  const control = new AbortController();
  control.abort();
  atender = (_peticion, respuesta) => json(respuesta, 200, RESPUESTA);
  await falla(cliente().turno(PETICION, control.signal), "cancelado");
  assert.equal(cuerpos.length, 0);
});

test("turno con una respuesta de más de 16 KiB se corta", async () => {
  atender = (_peticion, respuesta) => json(respuesta, 200, { ...RESPUESTA, texto: "a".repeat(17 * 1024) });
  await falla(cliente().turno(PETICION, new AbortController().signal), "demasiado-grande");
});

for (const [descripcion, cuerpo] of [
  ["sin JSON", "hola"],
  ["con campos de más", { ...RESPUESTA, orden: "borra" }],
  ["sin aviso", { texto: "Hecho.", archivos: [] }],
  ["con un aviso desconocido", { ...RESPUESTA, aviso: "abre-la-puerta" }],
  ["con texto vacío", { ...RESPUESTA, texto: "" }],
  ["con una ruta rara", { ...RESPUESTA, archivos: ["00 Inbox/<script>.md"] }],
  ["con once archivos", { ...RESPUESTA, archivos: Array.from({ length: 11 }, (_, indice) => `00 Inbox/${indice}.md`) }],
] as const) {
  test(`turno con una respuesta ${descripcion} se rechaza`, async () => {
    atender = (_peticion, respuesta) => json(respuesta, 200, cuerpo);
    await falla(cliente().turno(PETICION, new AbortController().signal), "respuesta");
  });
}

test("turno con una respuesta que no es JSON por su tipo se rechaza", async () => {
  atender = (_peticion, respuesta) => {
    const cuerpo = Buffer.from(JSON.stringify(RESPUESTA));
    respuesta.writeHead(200, { "content-type": "text/plain", "content-length": String(cuerpo.length) });
    respuesta.end(cuerpo);
  };
  await falla(cliente().turno(PETICION, new AbortController().signal), "respuesta");
});
