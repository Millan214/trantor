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
    expect(ESTADO_INICIAL).toEqual({ fase: "reposo", turno: null, respuesta: null, error: null, transcripcion: null, escribir: false, voz: "callada", fuenteDeVoz: null, turnoDeVoz: null, avisoDeVoz: null, boveda: null });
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
      transcripcion: null,
      escribir: false,
      voz: "callada",
      fuenteDeVoz: null,
      turnoDeVoz: TURNO,
      avisoDeVoz: null,
      boveda: null,
    });
  });

  it("lo guardado en la bóveda llega antes de la respuesta y se queda con ella", () => {
    const pensando: EventoDeVoz[] = [...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "pensando", turno: TURNO }];
    const guardado: EventoDeVoz = { tipo: "boveda", turno: TURNO, archivos: ["00 Inbox/idea.md"], aviso: null };
    expect(recorrer(...pensando, guardado, { tipo: "respuesta", turno: TURNO, texto: "Hecho" }).boveda).toEqual({ archivos: ["00 Inbox/idea.md"], aviso: null });
    const conAviso: EventoDeVoz = { tipo: "boveda", turno: TURNO, archivos: [], aviso: "sin-sincronizar" };
    expect(recorrer(...pensando, conAviso).boveda).toEqual({ archivos: [], aviso: "No he podido traer lo de casa." });
  });

  it("ignora la bóveda de otro turno o sin turno en marcha", () => {
    const guardado: EventoDeVoz = { tipo: "boveda", turno: OTRO, archivos: ["00 Inbox/idea.md"], aviso: null };
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "pensando", turno: TURNO }, guardado).boveda).toBeNull();
    expect(recorrer({ ...guardado, turno: TURNO }).boveda).toBeNull();
  });

  it("un turno nuevo borra lo guardado en el anterior", () => {
    const anterior = recorrer(
      ...ESCUCHANDO,
      { tipo: "pulsar" },
      { tipo: "pensando", turno: TURNO },
      { tipo: "boveda", turno: TURNO, archivos: ["00 Inbox/idea.md"], aviso: null },
      { tipo: "respuesta", turno: TURNO, texto: "Hecho" },
    );
    expect(transicion(anterior, { tipo: "pulsar" }).boveda).toBeNull();
    expect(transicion(anterior, { tipo: "texto-enviado", turno: OTRO }).boveda).toBeNull();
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
    expect(transicion(enviando, { tipo: "error-de-turno", turno: OTRO, codigo: "silencio", mensaje: "x" })).toBe(enviando);
    expect(transicion(enviando, { tipo: "transcribiendo", turno: OTRO })).toBe(enviando);
    expect(transicion(enviando, { tipo: "transcripcion", turno: OTRO, texto: "x" })).toBe(enviando);
  });

  it("ignora la respuesta si no hay turno en marcha", () => {
    expect(transicion(ESTADO_INICIAL, { tipo: "respuesta", turno: TURNO, texto: "x" })).toBe(ESTADO_INICIAL);
  });

  it("pasa a error con un error del turno o sin turno", () => {
    expect(recorrer(...ESCUCHANDO, { tipo: "error-de-turno", turno: TURNO, codigo: "silencio", mensaje: "Silencio" })).toEqual({
      fase: "error",
      turno: null,
      respuesta: null,
      error: "Silencio",
      transcripcion: null,
      escribir: false,
      voz: "callada",
      fuenteDeVoz: null,
      turnoDeVoz: null,
      avisoDeVoz: null,
      boveda: null,
    });
    expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "error-de-turno", turno: null, codigo: "interno", mensaje: "Mal" }).error).toBe("Mal");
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
    expect(transicion(conError, { tipo: "pulsar" })).toMatchObject({ fase: "pidiendo-permiso", turno: null, respuesta: "Hola", error: null });
  });

  it("transcribe, enseña lo dicho y piensa; lo dicho se queda junto a la respuesta", () => {
    const enviando = recorrer(...ESCUCHANDO, { tipo: "pulsar" });
    const transcribiendo = transicion(enviando, { tipo: "transcribiendo", turno: TURNO });
    expect(transcribiendo.fase).toBe("transcribiendo");
    const transcrito = transicion(transcribiendo, { tipo: "transcripcion", turno: TURNO, texto: "Hola, Giskard" });
    expect(transcrito).toMatchObject({ fase: "transcribiendo", transcripcion: "Hola, Giskard" });
    const pensando = transicion(transcrito, { tipo: "pensando", turno: TURNO });
    expect(pensando.fase).toBe("pensando");
    expect(transicion(pensando, { tipo: "respuesta", turno: TURNO, texto: "Anotado" })).toMatchObject({ fase: "reposo", respuesta: "Anotado", transcripcion: "Hola, Giskard" });
  });

  it("un turno nuevo borra lo dicho en el anterior", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "transcripcion", turno: TURNO, texto: "antes" }, { tipo: "respuesta", turno: TURNO, texto: "ok" });
    expect(transicion(respondido, { tipo: "pulsar" }).transcripcion).toBeNull();
    expect(transicion(respondido, { tipo: "texto-enviado", turno: OTRO }).transcripcion).toBeNull();
  });

  it("los errores de transcripción abren el cuadro de texto y los demás no", () => {
    for (const codigo of ["sin-voz", "transcripcion-fallida", "sin-creditos", "tope-diario", "sin-transcriptor"] as const) {
      expect(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "error-de-turno", turno: TURNO, codigo, mensaje: "x" }).escribir).toBe(true);
    }
    expect(recorrer(...ESCUCHANDO, { tipo: "error-de-turno", turno: TURNO, codigo: "silencio", mensaje: "x" }).escribir).toBe(false);
  });

  it("el botón Escribir abre y cierra el cuadro sin tocar el turno", () => {
    const abierto = transicion(ESTADO_INICIAL, { tipo: "alternar-escritura" });
    expect(abierto).toMatchObject({ fase: "reposo", escribir: true });
    expect(transicion(abierto, { tipo: "alternar-escritura" }).escribir).toBe(false);
  });

  it("un texto enviado piensa con su turno, desde reposo o error, y sigue con el cuadro abierto", () => {
    const abierto = transicion(ESTADO_INICIAL, { tipo: "alternar-escritura" });
    const enviado = transicion(abierto, { tipo: "texto-enviado", turno: OTRO });
    expect(enviado).toMatchObject({ fase: "pensando", turno: OTRO, escribir: true, error: null });
    expect(transicion(enviado, { tipo: "respuesta", turno: OTRO, texto: "Anotado" })).toMatchObject({ fase: "reposo", respuesta: "Anotado", escribir: true });
    const conError = recorrer({ tipo: "pulsar" }, { tipo: "fallo", mensaje: "x" });
    expect(transicion(conError, { tipo: "texto-enviado", turno: OTRO }).fase).toBe("pensando");
    const escuchando = recorrer(...ESCUCHANDO);
    expect(transicion(escuchando, { tipo: "texto-enviado", turno: OTRO })).toBe(escuchando);
  });

  it("la voz de la última respuesta pasa de callada a preparando, hablando y otra vez callada", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    expect(respondido).toMatchObject({ voz: "callada", turnoDeVoz: TURNO, avisoDeVoz: null });
    const preparando = transicion(respondido, { tipo: "voz-preparada", turno: TURNO });
    expect(preparando.voz).toBe("preparando");
    const hablando = transicion(preparando, { tipo: "voz-suena", turno: TURNO, fuente: "elevenlabs" });
    expect(hablando.voz).toBe("hablando");
    expect(transicion(hablando, { tipo: "voz-acabada", turno: TURNO, sonado: true, fuente: "elevenlabs" })).toMatchObject({ voz: "callada", avisoDeVoz: null });
  });

  it("si la voz no se ha podido reproducir, lo avisa", () => {
    const preparando = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" }, { tipo: "voz-preparada", turno: TURNO });
    expect(transicion(preparando, { tipo: "voz-acabada", turno: TURNO, sonado: false, fuente: "elevenlabs" })).toMatchObject({ voz: "callada", avisoDeVoz: "No he podido leer la respuesta en voz alta." });
  });

  it("voz-no deja la voz callada con el aviso de su motivo", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    expect(transicion(respondido, { tipo: "voz-no", turno: TURNO, motivo: "tope-diario" })).toMatchObject({
      voz: "callada",
      avisoDeVoz: "Hoy ya he hablado todo lo permitido. La respuesta está escrita.",
    });
  });

  it("ignora la voz de otro turno", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    for (const evento of [
      { tipo: "voz-preparada", turno: OTRO },
      { tipo: "voz-suena", turno: OTRO, fuente: "elevenlabs" },
      { tipo: "voz-acabada", turno: OTRO, sonado: false, fuente: "elevenlabs" },
      { tipo: "voz-no", turno: OTRO, motivo: "fallida" },
    ] as EventoDeVoz[]) {
      expect(transicion(respondido, evento)).toBe(respondido);
    }
  });

  it("pulsar o escribir otra vez calla la voz y borra el aviso", () => {
    const hablando = recorrer(
      ...ESCUCHANDO,
      { tipo: "pulsar" },
      { tipo: "respuesta", turno: TURNO, texto: "Hola" },
      { tipo: "voz-preparada", turno: TURNO },
      { tipo: "voz-suena", turno: TURNO, fuente: "elevenlabs" },
    );
    expect(transicion(hablando, { tipo: "pulsar" })).toMatchObject({ voz: "callada", turnoDeVoz: null, avisoDeVoz: null });
    expect(transicion(hablando, { tipo: "texto-enviado", turno: OTRO })).toMatchObject({ voz: "callada", turnoDeVoz: null });
    const avisado = transicion(recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" }), { tipo: "voz-no", turno: TURNO, motivo: "fallida" });
    expect(transicion(avisado, { tipo: "pulsar" }).avisoDeVoz).toBeNull();
  });

  it("al sonar ElevenLabs sabe qué voz está hablando", () => {
    const preparando = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" }, { tipo: "voz-preparada", turno: TURNO });
    expect(preparando).toMatchObject({ voz: "preparando", fuenteDeVoz: "elevenlabs" });
    const hablando = transicion(preparando, { tipo: "voz-suena", turno: TURNO, fuente: "elevenlabs" });
    expect(hablando).toMatchObject({ voz: "hablando", fuenteDeVoz: "elevenlabs" });
    expect(transicion(hablando, { tipo: "voz-acabada", turno: TURNO, sonado: true, fuente: "elevenlabs" })).toMatchObject({ voz: "callada", fuenteDeVoz: null });
  });

  it("la voz local elegida prepara, habla y acaba sin aviso", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    const preparando = transicion(respondido, { tipo: "voz-local", turno: TURNO, motivo: null });
    expect(preparando).toMatchObject({ voz: "preparando", fuenteDeVoz: "local", avisoDeVoz: null });
    const hablando = transicion(preparando, { tipo: "voz-suena", turno: TURNO, fuente: "local" });
    expect(hablando).toMatchObject({ voz: "hablando", fuenteDeVoz: "local" });
    expect(transicion(hablando, { tipo: "voz-acabada", turno: TURNO, sonado: true, fuente: "local" })).toMatchObject({ voz: "callada", fuenteDeVoz: null, avisoDeVoz: null });
  });

  it("si la voz del móvil no suena, lo avisa con su propio mensaje", () => {
    const preparando = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" }, { tipo: "voz-local", turno: TURNO, motivo: null });
    expect(transicion(preparando, { tipo: "voz-acabada", turno: TURNO, sonado: false, fuente: "local" })).toMatchObject({
      voz: "callada",
      avisoDeVoz: "La voz del móvil no ha podido leer la respuesta.",
    });
  });

  for (const [motivo, aviso] of [
    ["sin-creditos", "Uso la voz del móvil: se han acabado los créditos de ElevenLabs."],
    ["tope-diario", "Uso la voz del móvil: hoy ya se ha gastado el cupo de ElevenLabs."],
    ["fallida", "Uso la voz del móvil: ElevenLabs no ha podido leer la respuesta."],
    ["sin-sintetizador", "Uso la voz del móvil: ElevenLabs no está activado."],
  ] as const) {
    it(`el respaldo por ${motivo} lo avisa y lo mantiene al acabar`, () => {
      const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
      const respaldo = transicion(respondido, { tipo: "voz-local", turno: TURNO, motivo });
      expect(respaldo).toMatchObject({ voz: "preparando", fuenteDeVoz: "local", avisoDeVoz: aviso });
      const hablando = transicion(respaldo, { tipo: "voz-suena", turno: TURNO, fuente: "local" });
      expect(transicion(hablando, { tipo: "voz-acabada", turno: TURNO, sonado: true, fuente: "local" }).avisoDeVoz).toBe(aviso);
    });
  }

  it("sin voz local para la preferencia local lo avisa", () => {
    const respondido = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" });
    expect(transicion(respondido, { tipo: "sin-voz-local", turno: TURNO })).toMatchObject({
      voz: "callada",
      avisoDeVoz: "Este móvil no tiene una voz en español. La respuesta está escrita.",
    });
    expect(transicion(respondido, { tipo: "sin-voz-local", turno: OTRO })).toBe(respondido);
  });

  it("ignora lo que llega de la otra voz", () => {
    const local = recorrer(...ESCUCHANDO, { tipo: "pulsar" }, { tipo: "respuesta", turno: TURNO, texto: "Hola" }, { tipo: "voz-local", turno: TURNO, motivo: "fallida" });
    expect(transicion(local, { tipo: "voz-suena", turno: TURNO, fuente: "elevenlabs" })).toBe(local);
    expect(transicion(local, { tipo: "voz-acabada", turno: TURNO, sonado: false, fuente: "elevenlabs" })).toBe(local);
    expect(transicion(local, { tipo: "voz-local", turno: OTRO, motivo: null })).toBe(local);
  });

  it("callar deja la voz callada, olvida el turno y conserva el aviso", () => {
    const hablando = recorrer(
      ...ESCUCHANDO,
      { tipo: "pulsar" },
      { tipo: "respuesta", turno: TURNO, texto: "Hola" },
      { tipo: "voz-local", turno: TURNO, motivo: "sin-creditos" },
      { tipo: "voz-suena", turno: TURNO, fuente: "local" },
    );
    const callado = transicion(hablando, { tipo: "callar" });
    expect(callado).toMatchObject({ voz: "callada", fuenteDeVoz: null, turnoDeVoz: null, avisoDeVoz: hablando.avisoDeVoz });
    expect(transicion(callado, { tipo: "voz-acabada", turno: TURNO, sonado: false, fuente: "local" })).toBe(callado);
  });
});
