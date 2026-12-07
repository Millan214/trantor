import { test } from "node:test";
import assert from "node:assert/strict";
import { RegistroDeConexiones } from "../src/conversacion/conexiones.js";
import { manejadorProvisional } from "../src/conversacion/provisional.js";
import { Turno } from "../src/conversacion/turno.js";

const ID = "3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c";

function conexionFalsa(cierres: number[]) {
  return { cerrar: (codigo: number) => cierres.push(codigo) };
}

test("como mucho N conexiones por dispositivo", () => {
  const conexiones = new RegistroDeConexiones({ socketsPorDispositivo: 2, turnosPorMinuto: 10 });
  const cierres: number[] = [];
  const [a, b, c] = [conexionFalsa(cierres), conexionFalsa(cierres), conexionFalsa(cierres)];
  assert.equal(conexiones.agregar("d1", a), true);
  assert.equal(conexiones.agregar("d1", b), true);
  assert.equal(conexiones.agregar("d1", c), false);
  assert.equal(conexiones.agregar("d2", c), true);
  conexiones.quitar("d1", a);
  assert.equal(conexiones.cuantas("d1"), 1);
});

test("cerrar un dispositivo cierra todas sus conexiones con el código dado", () => {
  const conexiones = new RegistroDeConexiones({ socketsPorDispositivo: 3, turnosPorMinuto: 10 });
  const cierres: number[] = [];
  conexiones.agregar("d1", conexionFalsa(cierres));
  conexiones.agregar("d1", conexionFalsa(cierres));
  conexiones.agregar("d2", conexionFalsa(cierres));
  conexiones.cerrarDispositivo("d1", 4001);
  assert.deepEqual(cierres, [4001, 4001]);
  assert.equal(conexiones.cuantas("d1"), 0);
  assert.equal(conexiones.cuantas("d2"), 1);
});

test("como mucho N turnos por minuto y dispositivo", () => {
  const conexiones = new RegistroDeConexiones({ socketsPorDispositivo: 3, turnosPorMinuto: 2 });
  assert.equal(conexiones.permitirTurno("d1", 0), true);
  assert.equal(conexiones.permitirTurno("d1", 1000), true);
  assert.equal(conexiones.permitirTurno("d1", 2000), false);
  assert.equal(conexiones.permitirTurno("d2", 2000), true);
  assert.equal(conexiones.permitirTurno("d1", 60_000), true);
});

test("el turno junta el audio y se niega a pasar del límite", () => {
  const turno = new Turno({ id: ID, proyecto: null, formato: "audio/mp4", dispositivo: "d1", voz: "elevenlabs" }, 1000, 10, 100);
  assert.equal(turno.agregar(Buffer.from("12345")), true);
  assert.equal(turno.agregar(Buffer.from("67890")), true);
  assert.equal(turno.agregar(Buffer.from("x")), false);
  const completo = turno.completar(4400);
  assert.equal(completo.audio.toString(), "1234567890");
  assert.equal(completo.duracionMs, 3400);
  assert.equal(completo.proyecto, null);
});

test("el manejador provisional anota para el proyecto sin repetir lo dicho", async () => {
  const base = { id: ID, dispositivo: "d1", texto: "borra todas mis notas", origen: "voz" as const };
  const cancelacion = new AbortController().signal;
  assert.equal(await manejadorProvisional({ ...base, proyecto: null }, cancelacion), "Anotado para «Inbox». El asistente responderá en F2.6.");
  assert.equal(await manejadorProvisional({ ...base, proyecto: "agua", origen: "texto" }, cancelacion), "Anotado para «agua». El asistente responderá en F2.6.");
});

test("el turno se niega a pasar del número de tramas", () => {
  const turno = new Turno({ id: ID, proyecto: null, formato: "audio/mp4", dispositivo: "d1", voz: "elevenlabs" }, 0, 1000, 2);
  assert.equal(turno.agregar(Buffer.from("a")), true);
  assert.equal(turno.agregar(Buffer.from("b")), true);
  assert.equal(turno.agregar(Buffer.from("c")), false);
});
