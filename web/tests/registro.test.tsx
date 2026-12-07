import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Registro } from "../src/pantallas/Registro";
import { simularRed } from "./apoyo/red";

describe("Registro", () => {
  it("muestra los sucesos en español y los nombres como texto", async () => {
    simularRed({
      "GET /api/registro": {
        estado: 200,
        cuerpo: {
          registro: [
            { fecha: "2026-12-06T10:05:00.000Z", evento: "revocado", nombre: "<b>Móvil</b>", detalle: "propio" },
            { fecha: "2026-12-06T10:00:00.000Z", evento: "identidad-rechazada", suprimidos: 4 },
            { fecha: "2026-12-06T09:00:00.000Z", evento: "otra-cosa", detalle: "raro" },
          ],
        },
      },
    });
    render(<Registro alPerderSesion={vi.fn()} />);
    const lista = await screen.findByRole("list", { name: "Últimos sucesos" });
    const elementos = within(lista).getAllByRole("listitem");
    expect(elementos[0]?.textContent).toContain("Dispositivo revocado");
    expect(elementos[0]?.textContent).toContain("<b>Móvil</b>");
    expect(elementos[0]?.textContent).toContain("el propio");
    expect(lista.querySelector("b")).toBeNull();
    expect(elementos[1]?.textContent).toContain("Identidad rechazada");
    expect(elementos[1]?.textContent).toContain("y 4 más");
    expect(elementos[2]?.textContent).toContain("Suceso desconocido");
    expect(elementos[2]?.textContent).not.toContain("raro");
  });

  it("dice si no hay sucesos", async () => {
    simularRed({ "GET /api/registro": { estado: 200, cuerpo: { registro: [] } } });
    render(<Registro alPerderSesion={vi.fn()} />);
    expect(await screen.findByText("Todavía no hay nada en el registro.")).toBeTruthy();
  });

  it("avisa si se pierde la sesión", async () => {
    simularRed({ "GET /api/registro": { estado: 401, cuerpo: { error: "sesion", mensaje: "Este dispositivo no está emparejado." } } });
    const alPerderSesion = vi.fn();
    render(<Registro alPerderSesion={alPerderSesion} />);
    await waitFor(() => expect(alPerderSesion).toHaveBeenCalled());
  });
});
