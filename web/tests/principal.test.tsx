import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CLAVE_PROYECTO } from "../src/componentes/SelectorProyecto";
import { Principal } from "../src/pantallas/Principal";
import { simularRed } from "./apoyo/red";
import { TURNO, vozFalsa } from "./apoyo/voz";

function montar(voz = vozFalsa()) {
  const salir = vi.fn();
  render(<Principal salir={salir} comprobarSesion={vi.fn(async () => undefined)} dependencias={voz.dependencias} />);
  return { voz, salir };
}

describe("Principal", () => {
  it("carga los proyectos y habla con el elegido", async () => {
    simularRed({ "GET /api/proyectos": { estado: 200, cuerpo: { proyectos: ["Casa"], truncada: false, disponible: true } } });
    const { voz } = montar();
    await screen.findByRole("option", { name: "Casa" });
    fireEvent.change(screen.getByLabelText("Proyecto"), { target: { value: "Casa" } });
    fireEvent.click(screen.getByRole("button", { name: "Hablar" }));
    await waitFor(() => expect(voz.enviados()[0]).toMatchObject({ tipo: "inicio", proyecto: "Casa" }));
  });

  it("si el agente no responde, habla con Inbox y lo avisa", async () => {
    simularRed({ "GET /api/proyectos": { estado: 502, cuerpo: { error: "agente", mensaje: "El asistente no responde bien ahora mismo." } } });
    montar();
    expect((await screen.findByText("Ahora no puedo ver los proyectos. Hablas con Inbox.")).getAttribute("role")).toBe("status");
  });

  it("si se pierde la sesión al cargar, sale", async () => {
    simularRed({ "GET /api/proyectos": { estado: 401, cuerpo: { error: "sesion", mensaje: "Este dispositivo no está emparejado." } } });
    const { salir } = montar();
    await waitFor(() => expect(salir).toHaveBeenCalledWith("sesion"));
  });

  it("vuelve a Inbox si el servidor dice que el proyecto ya no existe", async () => {
    localStorage.setItem(CLAVE_PROYECTO, "Casa");
    simularRed({ "GET /api/proyectos": { estado: 200, cuerpo: { proyectos: ["Casa"], truncada: false, disponible: true } } });
    const { voz } = montar();
    await screen.findByRole("option", { name: "Casa" });
    fireEvent.click(screen.getByRole("button", { name: "Hablar" }));
    await waitFor(() => expect(voz.enviados()[0]).toMatchObject({ proyecto: "Casa" }));
    act(() => voz.servidor().alMensaje({ tipo: "error", id: TURNO, codigo: "proyecto-desconocido", mensaje: "Ese proyecto ya no existe. Elige otro." }));
    expect((screen.getByLabelText("Proyecto") as HTMLSelectElement).value).toBe("");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBeNull();
  });
});
