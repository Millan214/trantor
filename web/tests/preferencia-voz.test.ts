import { describe, expect, it } from "vitest";
import { CLAVE_DE_PREFERENCIA, guardarPreferencia, leerPreferencia } from "../src/voz/preferencia";

function almacenRoto(): Pick<Storage, "getItem" | "setItem"> {
  return {
    getItem: () => {
      throw new Error("bloqueado");
    },
    setItem: () => {
      throw new Error("lleno");
    },
  };
}

describe("preferencia de voz", () => {
  it("se guarda en giskard.voz", () => {
    expect(CLAVE_DE_PREFERENCIA).toBe("giskard.voz");
  });

  it("por defecto es ElevenLabs", () => {
    expect(leerPreferencia(localStorage)).toBe("elevenlabs");
  });

  it("lee lo que se guardó en este dispositivo", () => {
    for (const valor of ["elevenlabs", "local", "callada"] as const) {
      guardarPreferencia(valor, localStorage);
      expect(localStorage.getItem("giskard.voz")).toBe(valor);
      expect(leerPreferencia(localStorage)).toBe(valor);
    }
  });

  it("un valor que no conoce vuelve a ElevenLabs", () => {
    for (const valor of ["google", "LOCAL", "", " local", "null"]) {
      localStorage.setItem("giskard.voz", valor);
      expect(leerPreferencia(localStorage)).toBe("elevenlabs");
    }
  });

  it("si el almacén falla o no hay, no rompe", () => {
    expect(leerPreferencia(almacenRoto())).toBe("elevenlabs");
    expect(() => guardarPreferencia("local", almacenRoto())).not.toThrow();
    expect(leerPreferencia(null)).toBe("elevenlabs");
    expect(() => guardarPreferencia("local", null)).not.toThrow();
  });

  it("sin almacén indicado usa el localStorage", () => {
    guardarPreferencia("callada");
    expect(leerPreferencia()).toBe("callada");
  });
});
