import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BotonHablar } from "../src/componentes/BotonHablar";
import { ErrorDeMicrofono } from "../src/voz/grabadora";
import { TURNO, vozFalsa } from "./apoyo/voz";

function montar(voz = vozFalsa(), proyecto: string | null = null) {
  const propiedades = { alSalir: vi.fn(), comprobarSesion: vi.fn(async () => undefined), alProyectoDesconocido: vi.fn() };
  const vista = render(<BotonHablar proyecto={proyecto} dependencias={voz.dependencias} {...propiedades} />);
  return { voz, ...propiedades, vista };
}

function boton(): HTMLButtonElement {
  const encontrado = document.querySelector("button.boton-hablar");
  if (!(encontrado instanceof HTMLButtonElement)) throw new Error("no está el botón de hablar");
  return encontrado;
}

function cuadro(): HTMLTextAreaElement {
  return screen.getByRole("textbox", { name: "Escribe a Giskard" }) as HTMLTextAreaElement;
}

async function terminarConTranscripcion(voz: ReturnType<typeof vozFalsa>, texto: string) {
  fireEvent.click(boton());
  act(() => voz.servidor().alMensaje({ tipo: "estado", id: TURNO, estado: "transcribiendo" }));
  expect(screen.getByRole("status").textContent).toBe("Pasando tu voz a texto…");
  expect(boton().textContent).toBe("Transcribiendo…");
  act(() => voz.servidor().alMensaje({ tipo: "transcripcion", id: TURNO, texto }));
}

async function empezar(voz = vozFalsa(), proyecto: string | null = null) {
  const montado = montar(voz, proyecto);
  fireEvent.click(boton());
  await waitFor(() => expect(boton().getAttribute("aria-pressed")).toBe("true"));
  return montado;
}

describe("BotonHablar", () => {
  it("empieza en reposo, sin pulsar y con el estado anunciado", () => {
    montar();
    expect(boton().textContent).toBe("Hablar");
    expect(boton().getAttribute("aria-pressed")).toBe("false");
    const estado = screen.getByRole("status");
    expect(estado.getAttribute("aria-live")).toBe("polite");
    expect(estado.textContent).toBe("Pulsa para hablar.");
  });

  it("al pulsar abre el micrófono, conecta y manda el inicio con el proyecto", async () => {
    const { voz } = await empezar(vozFalsa(), "Casa");
    expect(voz.conexion.abrir).toHaveBeenCalled();
    expect(voz.enviados()[0]).toEqual({ tipo: "inicio", id: TURNO, proyecto: "Casa", formato: "audio/webm;codecs=opus" });
    expect(voz.microfono.grabar).toHaveBeenCalled();
    expect(boton().textContent).toBe("Terminar");
    expect(screen.getByRole("status").textContent).toBe("Te escucho. Pulsa otra vez para terminar.");
    act(() => voz.grabacion()?.alTrozo(new Blob(["a"])));
    expect(voz.conexion.enviarAudio).toHaveBeenCalledTimes(1);
  });

  it("manda Inbox como proyecto null", async () => {
    const { voz } = await empezar();
    expect(voz.enviados()[0]).toMatchObject({ proyecto: null });
  });

  it("al pulsar otra vez para, manda el fin y enseña la respuesta como texto", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    expect(voz.microfono.parar).toHaveBeenCalled();
    expect(voz.conexion.enviarAudio).toHaveBeenCalledTimes(1);
    expect(voz.enviados()[1]).toEqual({ tipo: "fin", id: TURNO });
    expect(screen.getByRole("status").textContent).toBe("Enviando el audio…");
    expect(boton().disabled).toBe(true);
    act(() => voz.servidor().alMensaje({ tipo: "estado", id: TURNO, estado: "pensando" }));
    expect(screen.getByRole("status").textContent).toBe("Giskard está pensando…");
    act(() => voz.servidor().alMensaje({ tipo: "respuesta", id: TURNO, texto: "<b>Hola</b>" }));
    const respuesta = screen.getByRole("region", { name: "Última respuesta" });
    expect(respuesta.textContent).toContain("<b>Hola</b>");
    expect(respuesta.querySelector("b")).toBeNull();
    expect(boton().textContent).toBe("Hablar");
    expect(boton().disabled).toBe(false);
  });

  it("manda el fin cuando la grabación llega al límite", async () => {
    const { voz } = await empezar();
    act(() => voz.grabacion()?.alTerminar("limite"));
    expect(voz.enviados()[1]).toEqual({ tipo: "fin", id: TURNO });
    expect(screen.getByRole("status").textContent).toBe("Enviando el audio…");
  });

  it("explica que no hay permiso para el micrófono y no manda nada", async () => {
    const voz = vozFalsa();
    voz.dependencias.abrirMicrofono = vi.fn(async () => {
      throw new ErrorDeMicrofono("permiso");
    });
    montar(voz);
    fireEvent.click(boton());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No tengo permiso para usar el micrófono. Revísalo en los ajustes del navegador."));
    expect(voz.conexion.enviar).not.toHaveBeenCalled();
    expect(boton().textContent).toBe("Hablar");
  });

  it("conecta antes de pedir el micrófono y, si no puede, no lo pide y comprueba la sesión", async () => {
    const voz = vozFalsa();
    voz.conexion.abrir.mockRejectedValue(new Error("sin red"));
    const { comprobarSesion } = montar(voz);
    fireEvent.click(boton());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No hay conexión con el servidor."));
    expect(voz.dependencias.abrirMicrofono).not.toHaveBeenCalled();
    expect(comprobarSesion).toHaveBeenCalled();
  });

  it("si se desmonta mientras pide el micrófono, lo suelta y cierra el socket", async () => {
    const voz = vozFalsa();
    let conceder: (microfono: typeof voz.microfono) => void = () => undefined;
    voz.dependencias.abrirMicrofono = vi.fn(() => new Promise<typeof voz.microfono>((resolver) => {
      conceder = resolver;
    }));
    const { vista } = montar(voz);
    fireEvent.click(boton());
    await waitFor(() => expect(voz.dependencias.abrirMicrofono).toHaveBeenCalled());
    vista.unmount();
    await act(async () => conceder(voz.microfono));
    expect(voz.microfono.parar).toHaveBeenCalled();
    expect(voz.conexion.cerrar).toHaveBeenCalled();
    expect(voz.conexion.enviar).not.toHaveBeenCalled();
  });

  it("cancela el turno si la página pasa a segundo plano mientras escucha", async () => {
    const { voz } = await empezar();
    const visibilidad = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    visibilidad.mockRestore();
    expect(voz.microfono.parar).toHaveBeenCalled();
    expect(voz.enviados()).toContainEqual({ tipo: "cancelar", id: TURNO });
    expect(screen.getByRole("status").textContent).toBe("He parado la grabación porque la app ha pasado a segundo plano.");
  });

  it("ante un error del turno para de grabar, cancela y lo enseña", async () => {
    const { voz } = await empezar();
    act(() => voz.servidor().alMensaje({ tipo: "error", id: TURNO, codigo: "silencio", mensaje: "No ha llegado audio en un rato y he cerrado el turno." }));
    expect(voz.microfono.parar).toHaveBeenCalled();
    expect(voz.enviados()).toContainEqual({ tipo: "cancelar", id: TURNO });
    expect(voz.enviados()).not.toContainEqual({ tipo: "fin", id: TURNO });
    expect(voz.conexion.enviarAudio).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("No ha llegado audio en un rato y he cerrado el turno.");
    expect(boton().getAttribute("aria-pressed")).toBe("false");
  });

  it("avisa si el proyecto ya no existe", async () => {
    const { voz, alProyectoDesconocido } = await empezar(vozFalsa(), "Viejo");
    act(() => voz.servidor().alMensaje({ tipo: "error", id: TURNO, codigo: "proyecto-desconocido", mensaje: "Ese proyecto ya no existe. Elige otro." }));
    expect(alProyectoDesconocido).toHaveBeenCalled();
  });

  it("vuelve a emparejar si el servidor cierra con 4001 o 4002", async () => {
    const revocado = await empezar();
    act(() => revocado.voz.servidor().alCerrar("revocado"));
    expect(revocado.alSalir).toHaveBeenCalledWith("revocado");
    expect(revocado.voz.microfono.parar).toHaveBeenCalled();
    revocado.vista.unmount();
    const caducado = await empezar();
    act(() => caducado.voz.servidor().alCerrar("caducado"));
    expect(caducado.alSalir).toHaveBeenCalledWith("caducado");
  });

  it("si se pierde la conexión a mitad de turno lo dice", async () => {
    const { voz } = await empezar();
    act(() => voz.servidor().alCerrar("perdida"));
    expect(screen.getByRole("status").textContent).toBe("Se ha perdido la conexión con el servidor.");
    expect(voz.microfono.parar).toHaveBeenCalled();
  });

  it("enseña lo transcrito como texto plano antes de la respuesta", async () => {
    const { voz } = await empezar();
    await terminarConTranscripcion(voz, "<img src=x onerror=alert(1)>Hola");
    const dicho = screen.getByText((_contenido, elemento) => elemento?.classList.contains("transcripcion") === true);
    expect(dicho.textContent).toBe("Has dicho: <img src=x onerror=alert(1)>Hola");
    expect(document.querySelector("img")).toBeNull();
    act(() => voz.servidor().alMensaje({ tipo: "estado", id: TURNO, estado: "pensando" }));
    act(() => voz.servidor().alMensaje({ tipo: "respuesta", id: TURNO, texto: "Anotado" }));
    expect(dicho.isConnected).toBe(true);
    expect(screen.getByRole("region", { name: "Última respuesta" }).textContent).toContain("Anotado");
  });

  it("el cuadro de texto está cerrado al empezar y el botón Escribir lo abre y lo cierra", () => {
    montar();
    expect(screen.queryByRole("textbox")).toBeNull();
    const escribir = screen.getByRole("button", { name: "Escribir" });
    expect(escribir.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(escribir);
    expect(cuadro().maxLength).toBe(2000);
    expect(escribir.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(escribir);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  for (const codigo of ["sin-voz", "transcripcion-fallida", "sin-creditos", "tope-diario", "sin-transcriptor"] as const) {
    it(`con ${codigo} abre el cuadro de texto`, async () => {
      const { voz } = await empezar();
      fireEvent.click(boton());
      act(() => voz.servidor().alMensaje({ tipo: "error", id: TURNO, codigo, mensaje: "Escríbelo." }));
      expect(cuadro()).toBeTruthy();
    });
  }

  it("envía lo escrito con el proyecto, sin espacios sobrantes ni tabuladores, y vacía el cuadro", async () => {
    const voz = vozFalsa();
    montar(voz, "Casa");
    fireEvent.click(screen.getByRole("button", { name: "Escribir" }));
    const enviar = screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement;
    expect(enviar.disabled).toBe(true);
    fireEvent.change(cuadro(), { target: { value: "  compra\tpan\r\ny leche  " } });
    expect(enviar.disabled).toBe(false);
    fireEvent.click(enviar);
    await waitFor(() => expect(voz.enviados()[0]).toEqual({ tipo: "texto", id: TURNO, proyecto: "Casa", texto: "compra pan\ny leche" }));
    await waitFor(() => expect(cuadro().value).toBe(""));
    expect(screen.getByRole("status").textContent).toBe("Giskard está pensando…");
    expect(boton().disabled).toBe(true);
    act(() => voz.servidor().alMensaje({ tipo: "respuesta", id: TURNO, texto: "Anotado" }));
    expect(screen.getByRole("region", { name: "Última respuesta" }).textContent).toContain("Anotado");
    expect(boton().disabled).toBe(false);
  });

  it("si no hay conexión al enviar lo escrito, lo dice y no borra el cuadro", async () => {
    const voz = vozFalsa();
    voz.conexion.abrir.mockRejectedValue(new Error("sin red"));
    montar(voz);
    fireEvent.click(screen.getByRole("button", { name: "Escribir" }));
    fireEvent.change(cuadro(), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("No hay conexión con el servidor."));
    expect(cuadro().value).toBe("hola");
  });

  it("quita los caracteres invisibles antes de enviar", async () => {
    const voz = vozFalsa();
    montar(voz);
    fireEvent.click(screen.getByRole("button", { name: "Escribir" }));
    fireEvent.change(cuadro(), { target: { value: "borra\u202e todo\u200b" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(voz.enviados()[0]).toMatchObject({ tipo: "texto", texto: "borra todo" }));
  });

  it("no envía un texto solo de espacios", () => {
    const voz = vozFalsa();
    montar(voz);
    fireEvent.click(screen.getByRole("button", { name: "Escribir" }));
    fireEvent.change(cuadro(), { target: { value: "   " } });
    expect((screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("al desmontarse suelta el micrófono y cierra el socket", async () => {
    const { voz, vista } = await empezar();
    vista.unmount();
    expect(voz.microfono.parar).toHaveBeenCalled();
    expect(voz.conexion.cerrar).toHaveBeenCalled();
  });
});

describe("BotonHablar con la voz de salida", () => {
  function responder(voz: ReturnType<typeof vozFalsa>) {
    act(() => voz.servidor().alMensaje({ tipo: "estado", id: TURNO, estado: "pensando" }));
    act(() => voz.servidor().alMensaje({ tipo: "respuesta", id: TURNO, texto: "Hola" }));
  }

  it("al pulsar desbloquea y calla el altavoz antes de esperar a nada", async () => {
    const voz = vozFalsa();
    montar(voz);
    fireEvent.click(boton());
    expect(voz.altavoz.desbloquear).toHaveBeenCalledTimes(1);
    expect(voz.altavoz.callar).toHaveBeenCalledTimes(1);
    expect(voz.conexion.abrir.mock.calls.length).toBeLessThanOrEqual(1);
    const desbloqueo = voz.altavoz.desbloquear.mock.invocationCallOrder[0] ?? Infinity;
    await waitFor(() => expect(voz.dependencias.abrirMicrofono).toHaveBeenCalled());
    expect(desbloqueo).toBeLessThan(voz.conexion.abrir.mock.invocationCallOrder[0] ?? 0);
    expect(desbloqueo).toBeLessThan((voz.dependencias.abrirMicrofono as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0] ?? 0);
  });

  it("al enviar lo escrito desbloquea y calla el altavoz antes de esperar a nada", async () => {
    const voz = vozFalsa();
    montar(voz);
    fireEvent.click(screen.getByRole("button", { name: "Escribir" }));
    fireEvent.change(cuadro(), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(voz.altavoz.desbloquear).toHaveBeenCalledTimes(1);
    expect(voz.altavoz.callar).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(voz.enviados()[0]).toMatchObject({ tipo: "texto" }));
    expect(voz.altavoz.desbloquear.mock.invocationCallOrder[0] ?? Infinity).toBeLessThan(voz.conexion.abrir.mock.invocationCallOrder[0] ?? 0);
  });

  it("tras la respuesta, reproduce la voz y dice que Giskard está hablando hasta que acaba", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    responder(voz);
    act(() => voz.servidor().alMensaje({ tipo: "voz", id: TURNO, formato: "audio/mpeg" }));
    expect(voz.altavoz.empezar).toHaveBeenCalledWith(TURNO);
    const trozo = new Uint8Array([1, 2]).buffer;
    act(() => voz.servidor().alAudio(trozo));
    expect(voz.altavoz.agregar).toHaveBeenCalledWith(trozo);
    act(() => voz.servidor().alMensaje({ tipo: "voz-fin", id: TURNO, bytes: 2 }));
    expect(voz.altavoz.terminar).toHaveBeenCalledWith(TURNO, 2);
    act(() => voz.sonido().alSonar(TURNO));
    expect(screen.getByRole("status").textContent).toBe("Giskard está hablando…");
    expect(boton().disabled).toBe(false);
    act(() => voz.sonido().alAcabar(TURNO, true));
    expect(screen.getByRole("status").textContent).toBe("Pulsa para hablar.");
    expect(document.querySelector(".aviso-voz")).toBeNull();
  });

  it("pulsar mientras habla calla la voz y empieza otro turno", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    responder(voz);
    act(() => voz.servidor().alMensaje({ tipo: "voz", id: TURNO, formato: "audio/mpeg" }));
    act(() => voz.servidor().alMensaje({ tipo: "voz-fin", id: TURNO, bytes: 2 }));
    act(() => voz.sonido().alSonar(TURNO));
    const callados = voz.altavoz.callar.mock.calls.length;
    fireEvent.click(boton());
    expect(voz.altavoz.callar.mock.calls.length).toBe(callados + 1);
    expect(screen.getByRole("status").textContent).not.toBe("Giskard está hablando…");
    act(() => voz.servidor().alMensaje({ tipo: "voz-fin", id: TURNO, bytes: 2 }));
    expect(voz.altavoz.terminar).toHaveBeenCalledTimes(1);
  });

  it("ignora la voz de un turno que no es el de la última respuesta", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    responder(voz);
    act(() => voz.servidor().alMensaje({ tipo: "voz", id: "22222222-2222-4222-8222-222222222222", formato: "audio/mpeg" }));
    expect(voz.altavoz.empezar).not.toHaveBeenCalled();
  });

  it("con voz-no enseña el aviso de su motivo como texto", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    responder(voz);
    act(() => voz.servidor().alMensaje({ tipo: "voz-no", id: TURNO, motivo: "sin-creditos" }));
    expect(document.querySelector(".aviso-voz")?.textContent).toBe("Se han acabado los créditos de la voz. La respuesta está escrita.");
    expect(screen.getByRole("region", { name: "Última respuesta" }).textContent).toContain("Hola");
  });

  it("si la voz no ha podido sonar, lo avisa", async () => {
    const { voz } = await empezar();
    fireEvent.click(boton());
    responder(voz);
    act(() => voz.servidor().alMensaje({ tipo: "voz", id: TURNO, formato: "audio/mpeg" }));
    act(() => voz.servidor().alMensaje({ tipo: "voz-fin", id: TURNO, bytes: 2 }));
    act(() => voz.sonido().alAcabar(TURNO, false));
    expect(document.querySelector(".aviso-voz")?.textContent).toBe("No he podido leer la respuesta en voz alta.");
  });

  it("al desmontarse calla la voz", async () => {
    const { voz, vista } = await empezar();
    const callados = voz.altavoz.callar.mock.calls.length;
    vista.unmount();
    expect(voz.altavoz.callar.mock.calls.length).toBe(callados + 1);
  });
});
