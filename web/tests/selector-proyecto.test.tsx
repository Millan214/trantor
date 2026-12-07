import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ListaDeProyectos } from "../src/api";
import { CLAVE_PROYECTO, SelectorProyecto, useProyecto } from "../src/componentes/SelectorProyecto";

function Prueba({ lista }: { lista: ListaDeProyectos | null }) {
  const proyecto = useProyecto(lista);
  return (
    <>
      <SelectorProyecto lista={lista} elegido={proyecto.elegido} alElegir={proyecto.elegir} aviso={proyecto.aviso} />
      <span aria-label="elegido">{proyecto.elegido === null ? "null" : proyecto.elegido}</span>
      <button type="button" onClick={proyecto.olvidar}>
        olvidar
      </button>
    </>
  );
}

function lista(proyectos: string[], disponible = true): ListaDeProyectos {
  return { proyectos, truncada: false, disponible };
}

function opciones(): string[] {
  return Array.from((screen.getByLabelText("Proyecto") as HTMLSelectElement).options).map((opcion) => opcion.textContent ?? "");
}

function elegido(): string {
  return screen.getByLabelText("elegido").textContent ?? "";
}

describe("SelectorProyecto", () => {
  it("pone Inbox primero y por defecto, que se envía como null", () => {
    render(<Prueba lista={lista(["Casa", "Trabajo"])} />);
    expect(opciones()).toEqual(["Inbox", "Casa", "Trabajo"]);
    expect((screen.getByLabelText("Proyecto") as HTMLSelectElement).value).toBe("");
    expect(elegido()).toBe("null");
  });

  it("guarda la elección en localStorage", () => {
    render(<Prueba lista={lista(["Casa", "Trabajo"])} />);
    fireEvent.change(screen.getByLabelText("Proyecto"), { target: { value: "Trabajo" } });
    expect(elegido()).toBe("Trabajo");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBe("Trabajo");
    fireEvent.change(screen.getByLabelText("Proyecto"), { target: { value: "" } });
    expect(elegido()).toBe("null");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBeNull();
  });

  it("recupera la elección guardada si el proyecto sigue existiendo", () => {
    localStorage.setItem(CLAVE_PROYECTO, "Casa");
    render(<Prueba lista={lista(["Casa"])} />);
    expect(elegido()).toBe("Casa");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("si el proyecto guardado ya no existe, vuelve a Inbox y avisa", () => {
    localStorage.setItem(CLAVE_PROYECTO, "Viejo");
    render(<Prueba lista={lista(["Casa"])} />);
    expect(elegido()).toBe("null");
    expect(screen.getByRole("status").textContent).toBe("El proyecto «Viejo» ya no existe. Hablas con Inbox.");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBeNull();
  });

  it("mientras carga la lista no da por perdido el proyecto guardado", () => {
    localStorage.setItem(CLAVE_PROYECTO, "Casa");
    render(<Prueba lista={null} />);
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBe("Casa");
    expect(opciones()).toEqual(["Inbox"]);
  });

  it("si los proyectos no están disponibles usa Inbox sin borrar la elección", () => {
    localStorage.setItem(CLAVE_PROYECTO, "Casa");
    render(<Prueba lista={lista([], false)} />);
    expect(elegido()).toBe("null");
    expect(opciones()).toEqual(["Inbox"]);
    expect(screen.getByRole("status").textContent).toBe("Ahora no puedo ver los proyectos. Hablas con Inbox.");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBe("Casa");
  });

  it("ignora un valor guardado que no puede ser un proyecto", () => {
    localStorage.setItem(CLAVE_PROYECTO, "x".repeat(61));
    render(<Prueba lista={lista(["Casa"])} />);
    expect(elegido()).toBe("null");
  });

  it("pinta los nombres como texto, nunca como HTML", () => {
    const { container } = render(<Prueba lista={lista(['<img src=x onerror="alert(1)">'])} />);
    expect(opciones()[1]).toBe('<img src=x onerror="alert(1)">');
    expect(container.querySelector("img")).toBeNull();
  });

  it("olvida el proyecto que el servidor ya no reconoce", () => {
    localStorage.setItem(CLAVE_PROYECTO, "Casa");
    render(<Prueba lista={lista(["Casa"])} />);
    fireEvent.click(screen.getByRole("button", { name: "olvidar" }));
    expect(elegido()).toBe("null");
    expect(screen.getByRole("status").textContent).toBe("El proyecto «Casa» ya no existe. Hablas con Inbox.");
    expect(localStorage.getItem(CLAVE_PROYECTO)).toBeNull();
  });

  it("avisa si la lista está truncada", () => {
    render(<Prueba lista={{ proyectos: ["Casa"], truncada: true, disponible: true }} />);
    expect(screen.getByText("Solo se muestran los primeros proyectos.")).toBeTruthy();
  });
});
