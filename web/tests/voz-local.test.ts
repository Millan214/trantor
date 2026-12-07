import { describe, expect, it, vi } from "vitest";
import { crearVozLocal, elegirVozEspanola, partirEnFrases, sistemaDelNavegador } from "../src/voz/vozLocal";
import type { EnunciadoLocal, OyentesDeVozLocal, SistemaDeVoz, VozDelSistema } from "../src/voz/vozLocal";

const TURNO = "11111111-1111-4111-8111-111111111111";

function voz(lang: string, localService = true, name = lang): VozDelSistema {
  return { lang, localService, name };
}

function sistemaFalso(voces: VozDelSistema[] = [voz("es-ES")]) {
  const dichos: EnunciadoLocal[] = [];
  let alCambiar: (() => void) | null = null;
  const sistema = {
    voces: vi.fn(() => voces),
    hablar: vi.fn((enunciado: EnunciadoLocal) => {
      dichos.push(enunciado);
    }),
    cancelar: vi.fn(),
    alCambiarVoces: vi.fn((oyente: () => void) => {
      alCambiar = oyente;
      return () => {
        alCambiar = null;
      };
    }),
  } satisfies SistemaDeVoz;
  return {
    sistema,
    dichos,
    cambiarVoces: (nuevas: VozDelSistema[]) => {
      voces = nuevas;
      alCambiar?.();
    },
    escuchaVoces: () => alCambiar !== null,
  };
}

function oyentesFalsos() {
  return { alSonar: vi.fn(), alAcabar: vi.fn(), alCambiarDisponible: vi.fn() } satisfies OyentesDeVozLocal;
}

describe("elegirVozEspanola", () => {
  it("prefiere es-ES a otras voces en español", () => {
    expect(elegirVozEspanola([voz("en-US"), voz("es-MX"), voz("es-ES")])?.lang).toBe("es-ES");
  });

  it("sin es-ES elige cualquier es-*", () => {
    expect(elegirVozEspanola([voz("en-GB"), voz("es-US")])?.lang).toBe("es-US");
  });

  it("entiende el guion bajo y las mayúsculas de Android", () => {
    expect(elegirVozEspanola([voz("es-MX"), voz("ES_es")])?.lang).toBe("ES_es");
  });

  it("no confunde otros idiomas que empiezan por es", () => {
    expect(elegirVozEspanola([voz("est-EE"), voz("en-US")])).toBeNull();
  });

  it("descarta las voces que no son del propio dispositivo (RS11)", () => {
    expect(elegirVozEspanola([voz("es-ES", false), voz("es-MX", true)])?.lang).toBe("es-MX");
    expect(elegirVozEspanola([voz("es-ES", false)])).toBeNull();
  });

  it("sin voces en español no hay voz", () => {
    expect(elegirVozEspanola([])).toBeNull();
  });
});

describe("partirEnFrases", () => {
  it("parte en frases y quita los espacios", () => {
    expect(partirEnFrases("Hola. ¿Qué tal?  Bien… Adiós!")).toEqual(["Hola.", "¿Qué tal?", "Bien…", "Adiós!"]);
  });

  it("un texto sin puntos es una sola frase", () => {
    expect(partirEnFrases("hola qué tal")).toEqual(["hola qué tal"]);
  });

  it("parte las frases largas por palabras sin pasar del máximo", () => {
    const frases = partirEnFrases(`${"palabra ".repeat(60).trim()}.`, 50);
    expect(frases.length).toBeGreaterThan(1);
    for (const frase of frases) expect(frase.length).toBeLessThanOrEqual(50);
    expect(frases.join(" ")).toBe(`${"palabra ".repeat(60).trim()}.`);
  });

  it("corta una palabra más larga que el máximo", () => {
    expect(partirEnFrases("x".repeat(25), 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
  });

  it("un texto vacío no tiene frases", () => {
    expect(partirEnFrases("   ")).toEqual([]);
  });
});

describe("crearVozLocal", () => {
  it("sin síntesis en el navegador no está disponible y no habla", () => {
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: null });
    expect(local.disponible()).toBe(false);
    expect(local.decir(TURNO, "Hola")).toBe(false);
    expect(() => {
      local.desbloquear();
      local.callar();
      local.soltar();
    }).not.toThrow();
  });

  it("sin voz en español no está disponible", () => {
    const { sistema } = sistemaFalso([voz("en-US")]);
    const local = crearVozLocal(oyentesFalsos(), { sistema });
    expect(local.disponible()).toBe(false);
    expect(local.decir(TURNO, "Hola")).toBe(false);
    expect(sistema.hablar).not.toHaveBeenCalled();
  });

  it("las voces que llegan tarde la hacen disponible y lo avisa", () => {
    const falso = sistemaFalso([]);
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    expect(local.disponible()).toBe(false);
    falso.cambiarVoces([voz("es-ES")]);
    expect(local.disponible()).toBe(true);
    expect(oyentes.alCambiarDisponible).toHaveBeenCalledWith(true);
    falso.cambiarVoces([voz("es-ES")]);
    expect(oyentes.alCambiarDisponible).toHaveBeenCalledTimes(1);
    falso.cambiarVoces([]);
    expect(oyentes.alCambiarDisponible).toHaveBeenLastCalledWith(false);
  });

  it("soltar deja de escuchar el cambio de voces y calla", () => {
    const falso = sistemaFalso();
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    expect(falso.escuchaVoces()).toBe(true);
    local.soltar();
    expect(falso.escuchaVoces()).toBe(false);
    expect(falso.sistema.cancelar).toHaveBeenCalled();
  });

  it("dice la respuesta limpia, frase a frase, con la voz elegida", () => {
    const elegida = voz("es-ES", true, "Mónica");
    const falso = sistemaFalso([voz("es-MX"), elegida]);
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    expect(local.decir(TURNO, "# Hola\n\n**Mira** [la nota](https://example.com). ¿Vale?")).toBe(true);
    expect(falso.dichos.map((dicho) => dicho.texto)).toEqual(["Hola Mira la nota.", "¿Vale?"]);
    for (const dicho of falso.dichos) {
      expect(dicho.voz).toBe(elegida);
      expect(dicho.volumen).toBe(1);
    }
  });

  it("no pasa del máximo que habla el servidor", () => {
    const falso = sistemaFalso();
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    local.decir(TURNO, "palabra ".repeat(200));
    expect(falso.dichos.map((dicho) => dicho.texto).join(" ").length).toBeLessThanOrEqual(600);
  });

  it("una respuesta sin nada que decir no habla", () => {
    const falso = sistemaFalso();
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    expect(local.decir(TURNO, "** __ ``")).toBe(false);
    expect(falso.sistema.hablar).not.toHaveBeenCalled();
  });

  it("avisa al empezar la primera frase y al acabar la última", () => {
    const falso = sistemaFalso();
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    local.decir(TURNO, "Uno. Dos.");
    const [primera, segunda] = falso.dichos;
    primera?.alEmpezar?.();
    expect(oyentes.alSonar).toHaveBeenCalledWith(TURNO);
    primera?.alAcabar?.();
    segunda?.alEmpezar?.();
    expect(oyentes.alSonar).toHaveBeenCalledTimes(1);
    expect(oyentes.alAcabar).not.toHaveBeenCalled();
    segunda?.alAcabar?.();
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, true);
  });

  it("si falla antes de sonar, acaba sin haber sonado y corta lo que queda", () => {
    const falso = sistemaFalso();
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    local.decir(TURNO, "Uno. Dos.");
    const cancelaciones = falso.sistema.cancelar.mock.calls.length;
    falso.dichos[0]?.alFallar?.();
    expect(oyentes.alAcabar).toHaveBeenCalledWith(TURNO, false);
    expect(falso.sistema.cancelar.mock.calls.length).toBe(cancelaciones + 1);
    falso.dichos[1]?.alFallar?.();
    falso.dichos[1]?.alAcabar?.();
    expect(oyentes.alAcabar).toHaveBeenCalledTimes(1);
  });

  it("callar cancela y no avisa de nada de lo que ya estaba en marcha", () => {
    const falso = sistemaFalso();
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    local.decir(TURNO, "Uno. Dos.");
    local.callar();
    expect(falso.sistema.cancelar).toHaveBeenCalled();
    falso.dichos[0]?.alEmpezar?.();
    falso.dichos[0]?.alFallar?.();
    falso.dichos[1]?.alAcabar?.();
    expect(oyentes.alSonar).not.toHaveBeenCalled();
    expect(oyentes.alAcabar).not.toHaveBeenCalled();
  });

  it("decir otra cosa corta la anterior", () => {
    const falso = sistemaFalso();
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    local.decir(TURNO, "Uno.");
    const anterior = falso.dichos[0];
    local.decir("22222222-2222-4222-8222-222222222222", "Dos.");
    anterior?.alAcabar?.();
    expect(oyentes.alAcabar).not.toHaveBeenCalled();
  });

  it("desbloquear dice algo vacío y sin volumen, una sola vez", () => {
    const falso = sistemaFalso();
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    local.desbloquear();
    local.desbloquear();
    expect(falso.sistema.hablar).toHaveBeenCalledTimes(1);
    expect(falso.dichos[0]).toMatchObject({ texto: "", volumen: 0 });
  });

  it("sin voz propia elegida no desbloquea, para no usar la voz por defecto del navegador", () => {
    const falso = sistemaFalso([]);
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    local.desbloquear();
    expect(falso.sistema.hablar).not.toHaveBeenCalled();
    falso.cambiarVoces([voz("es-ES", false)]);
    local.desbloquear();
    expect(falso.sistema.hablar).not.toHaveBeenCalled();
    const propia = voz("es-ES", true, "Mónica");
    falso.cambiarVoces([propia]);
    local.desbloquear();
    expect(falso.sistema.hablar).toHaveBeenCalledTimes(1);
    expect(falso.dichos[0]?.voz).toBe(propia);
  });

  it("cambia los ángulos por espacios para que nadie lo lea como SSML", () => {
    const falso = sistemaFalso();
    const local = crearVozLocal(oyentesFalsos(), { sistema: falso.sistema });
    local.decir(TURNO, 'Hola <speak><break time="9s"/>mundo</speak>.');
    const dicho = falso.dichos.map((enunciado) => enunciado.texto).join(" ");
    expect(dicho).not.toMatch(/[<>]/u);
    expect(dicho).toBe('Hola speak break time="9s"/ mundo /speak .');
  });

  it("si el sistema lanza al hablar, no rompe y acaba sin sonar", () => {
    const falso = sistemaFalso();
    falso.sistema.hablar.mockImplementation(() => {
      throw new Error("roto");
    });
    const oyentes = oyentesFalsos();
    const local = crearVozLocal(oyentes, { sistema: falso.sistema });
    expect(() => local.desbloquear()).not.toThrow();
    expect(local.decir(TURNO, "Hola.")).toBe(false);
  });
});

describe("sistemaDelNavegador", () => {
  it("sin speechSynthesis no hay sistema", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    expect(sistemaDelNavegador()).toBeNull();
  });

  it("envuelve speechSynthesis y SpeechSynthesisUtterance", () => {
    const hablados: Record<string, unknown>[] = [];
    const oyentes = new Map<string, () => void>();
    const real = {
      getVoices: vi.fn(() => [{ lang: "es-ES", localService: true, name: "Mónica" }]),
      speak: vi.fn((enunciado: Record<string, unknown>) => hablados.push(enunciado)),
      cancel: vi.fn(),
      addEventListener: vi.fn((tipo: string, oyente: () => void) => oyentes.set(tipo, oyente)),
      removeEventListener: vi.fn((tipo: string) => oyentes.delete(tipo)),
    };
    class Enunciado {
      text: string;
      lang = "";
      voice: unknown = null;
      volume = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(texto: string) {
        this.text = texto;
      }
    }
    vi.stubGlobal("speechSynthesis", real);
    vi.stubGlobal("SpeechSynthesisUtterance", Enunciado);
    const sistema = sistemaDelNavegador();
    expect(sistema).not.toBeNull();
    const [mónica] = sistema?.voces() ?? [];
    expect(mónica?.name).toBe("Mónica");
    const alAcabar = vi.fn();
    sistema?.hablar({ texto: "Hola.", voz: mónica ?? null, volumen: 1, alAcabar });
    expect(hablados[0]).toMatchObject({ text: "Hola.", lang: "es-ES", voice: mónica, volume: 1 });
    (hablados[0]?.onend as () => void)();
    expect(alAcabar).toHaveBeenCalled();
    const quitar = sistema?.alCambiarVoces(() => undefined);
    expect(oyentes.has("voiceschanged")).toBe(true);
    quitar?.();
    expect(oyentes.has("voiceschanged")).toBe(false);
    sistema?.cancelar();
    expect(real.cancel).toHaveBeenCalled();
  });
});
