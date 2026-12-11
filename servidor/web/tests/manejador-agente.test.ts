import { test } from "node:test";
import assert from "node:assert/strict";
import type { PeticionDeTurno as PeticionAlAgente, RespuestaDeTurno } from "../../agente/src/turno/protocolo.js";
import { ErrorDelAgente } from "../src/cliente-agente.js";
import type { ClienteAgente, FalloDelAgente } from "../src/cliente-agente.js";
import { crearManejadorAgente } from "../src/conversacion/manejador-agente.js";
import { ErrorDeTurno } from "../src/conversacion/turno.js";
import type { PeticionDeTurno } from "../src/conversacion/turno.js";
import type { CodigoDeErrorDeTurno } from "../src/protocolo.js";

const PETICION: PeticionDeTurno = {
  id: "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c",
  dispositivo: "AbCdEfGhIjKlMnOpQrStUv",
  proyecto: null,
  texto: "Guarda en el inbox: llamar al fontanero.",
  origen: "voz",
};

const RESPUESTA: RespuestaDeTurno = { texto: "Apuntado en el inbox.", archivos: ["00 Inbox/fontanero.md"], aviso: null };

function clienteFalso(turno: ClienteAgente["turno"]): Pick<ClienteAgente, "turno"> & { recibidas: PeticionAlAgente[] } {
  const recibidas: PeticionAlAgente[] = [];
  return {
    recibidas,
    turno: async (peticion, senal) => {
      recibidas.push(peticion);
      return turno(peticion, senal);
    },
  };
}

async function fallaCon(promesa: Promise<unknown>, codigo: CodigoDeErrorDeTurno): Promise<void> {
  await assert.rejects(promesa, (error: unknown) => error instanceof ErrorDeTurno && error.codigo === codigo);
}

test("pasa el turno al agente y devuelve su respuesta", async () => {
  const cliente = clienteFalso(async () => RESPUESTA);
  const manejador = crearManejadorAgente(cliente);
  assert.deepEqual(await manejador(PETICION, new AbortController().signal), RESPUESTA);
  assert.deepEqual(cliente.recibidas, [PETICION]);
});

test("pasa la misma señal de cancelación al cliente", async () => {
  const control = new AbortController();
  let recibida: AbortSignal | null = null;
  const manejador = crearManejadorAgente(
    clienteFalso(async (_peticion, senal) => {
      recibida = senal;
      return RESPUESTA;
    }),
  );
  await manejador(PETICION, control.signal);
  assert.equal(recibida, control.signal);
});

test("limpia el texto antes de mandarlo: controles, invisibles, NFC y 2000 caracteres", async () => {
  const cliente = clienteFalso(async () => RESPUESTA);
  const manejador = crearManejadorAgente(cliente);
  const sucio = `  Ñan​du\u0007 ${"café".normalize("NFD")}\tfin  `;
  await manejador({ ...PETICION, texto: sucio }, new AbortController().signal);
  assert.equal(cliente.recibidas[0]?.texto, "Ñandu café fin");
  await manejador({ ...PETICION, texto: "a".repeat(2500) }, new AbortController().signal);
  assert.equal(Array.from(cliente.recibidas[1]?.texto ?? "").length, 2000);
});

test("un texto que queda vacío al limpiarlo no llega al agente", async () => {
  const cliente = clienteFalso(async () => RESPUESTA);
  await fallaCon(crearManejadorAgente(cliente)({ ...PETICION, texto: " ​\u0007 " }, new AbortController().signal), "sin-voz");
  assert.equal(cliente.recibidas.length, 0);
});

for (const [fallo, codigo] of [
  ["ocupado", "agente-ocupado"],
  ["tope", "tope-de-turnos"],
  ["tiempo", "sin-respuesta"],
  ["no-disponible", "agente-no-disponible"],
  ["ausente", "agente-no-disponible"],
  ["no-autorizada", "agente-fallido"],
  ["fallo", "agente-fallido"],
  ["respuesta", "agente-fallido"],
  ["demasiado-grande", "agente-fallido"],
  ["invalida", "agente-fallido"],
  ["cancelado", "interno"],
] as const satisfies ReadonlyArray<readonly [FalloDelAgente, CodigoDeErrorDeTurno]>) {
  test(`el fallo «${fallo}» del agente llega a la PWA como «${codigo}»`, async () => {
    const manejador = crearManejadorAgente(
      clienteFalso(async () => {
        throw new ErrorDelAgente(fallo);
      }),
    );
    await fallaCon(manejador(PETICION, new AbortController().signal), codigo);
  });
}

test("un 422 con proyecto es que el proyecto ya no existe", async () => {
  const manejador = crearManejadorAgente(
    clienteFalso(async () => {
      throw new ErrorDelAgente("invalida");
    }),
  );
  await fallaCon(manejador({ ...PETICION, proyecto: "agua" }, new AbortController().signal), "proyecto-desconocido");
});

test("un error que no es del agente no se disfraza", async () => {
  const manejador = crearManejadorAgente(
    clienteFalso(async () => {
      throw new TypeError("roto");
    }),
  );
  await assert.rejects(manejador(PETICION, new AbortController().signal), TypeError);
});
