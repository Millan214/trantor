import { describe, expect, it } from "vitest";
import { ESTADO_INICIAL, transicion } from "../src/voz/maquina";
import type { EstadoDeVoz, EventoDeVoz } from "../src/voz/maquina";

const TURNO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

function recorrer(...eventos: EventoDeVoz[]): EstadoDeVoz {
  return eventos.reduce(transicion, ESTADO_INICIAL);
}

const ESCUCHANDO: EventoDeVoz[] = [{ tipo: "pulsar" }, { tipo: "microfono-listo", turno: TURNO }];

describe("máquina de estados de la voz", () => {
  it("empieza en reposo y sin respuesta", () => {
    expect(ESTADO_INICIAL).toEqual({ fase: "reposo", turno: null, respuesta: null, error: null });
  });

  it("recorre el camino feliz: pedir permiso, escuchar, enviar, pensar y responder", () => {
    expect(recorrer({ tipo: "pulsar" }).fase).toBe("pidiendo-permiso");
    expect(recorrer(...ESCUCHANDO)).toMatchObject({ fase: "escuchando", turno: TURNO });
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" })).toMatchObject({ fase: "enviando", turno: TURNO });
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "pensando", turno: TURNO }).fase).toBe("pensando");
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "pensando", turno: TURNO }, { tipo: "respuesta", turno: TURNO, texto: "Hola" })).toEqual({
      fase: "reposo",
      turno: null,
      respuesta: "Hola",
      error: null,
    });
  });

  it("pasa a enviando cuando la grabación termina sola", () => {
    expect(recorrer(...ESCUCHANDO, { tipo: "grabacion-terminada" }).fase).toBe("enviando");
  });

  it("ignora las pulsaciones mientras pide permiso, envía o piensa", () => {
    const pidiendo = recorrer({ tipo: "pulsar" });
    expect(transicion(pidiendo, { tipo: "pulsar" })).toBe(pidiendo);
    const enviando = recorrer(...ESCUCHANDO, { tipo: "pulsar" });
    expect(transicion(enviando, { tipo: "pulsar" })).toBe(enviando);
    const pensando = transicion(enviando, { tipo: "pensando", turno: TURNO });
    expect(transicion(pensando, { tipo: "pulsar" })).toBe(pensando);
  });

  it("ignora mensajes de otro turno", () => {
    const enviando = recorrer(...ESCUCHANDO, { tipo: "pulsar" });
    expect(transicion(enviando, { tipo: "pensando", turno: OTRO })).toBe(enviando);
    expect(transicion(enviando, { tipo: "respuesta", turno: OTRO, texto: "x" })).toBe(enviando);
    expect(transicion(enviando, { tipo: "error-de-turno", turno: OTRO, mensaje: "x" })).toBe(enviando);
  });

  it("ignora la respuesta si no hay turno en marcha", () => {
    expect(transicion(ESTADO_INICIAL, { tipo: "respuesta", turno: TURNO, texto: "x" })).toBe(ESTADO_INICIAL);
  });

  it("pasa a error con un error del turno o sin turno", () => {
    expect(recorrer(...ESCUCHANDO, { tipo: "error-de-turno", turno: TURNO, mensaje: "Silencio" })).toEqual({ fase: "error", turno: null, respuesta: null, error: "Silencio" });
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "error-de-turno", turno: null, mensaje: "Mal" }).error).toBe("Mal");
  });

  it("pasa a error si falla el micrófono", () => {
    expect(recorrer({ tipo: "pulsar" }, { tipo: "fallo", mensaje: "Sin permiso" })).toMatchObject({ fase: "error", error: "Sin permiso" });
  });

  it("al perder la conexión solo avisa si había algo en marcha", () => {
    expect(transicion(ESTADO_INICIAL, { tipo: "conexion-perdida" })).toBe(ESTADO_INICIAL);
    expect(recorrer(...ESCUCHANDO, { tipo: "conexion-perdida" })).toMatchObject({ fase: "error", error: "Se ha perdido la conexión con el servidor." });
  });

  it("desde error se vuelve a empezar pulsando y se conserva la última respuesta", () => {
    const conRespuesta = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    const conError = transicion(transicion(conRespuesta, { tipo: "pulsar" }), { tipo: "fallo", mensaje: "x" });
    expect(transicion(conError, { tipo: "pulsar" })).toEqual({ fase: "pidiendo-permiso", turno: null, respuesta: "Hola", error: null });
  });
});
