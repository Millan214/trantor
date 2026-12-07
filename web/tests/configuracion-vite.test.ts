import type { ConfigEnv, UserConfig } from "vite";
import { describe, expect, it, vi } from "vitest";
import configuracion from "../vite.config";

function resolver(entorno: Partial<ConfigEnv>): UserConfig {
  const fabrica = configuracion as unknown as (entorno: ConfigEnv) => UserConfig;
  return fabrica({ command: "serve", mode: "development", isSsrBuild: false, isPreview: false, ...entorno });
}

describe("vite.config", () => {
  it("en desarrollo solo escucha en 127.0.0.1 y monta el proxy con la identidad", () => {
    vi.stubEnv("USUARIO_TAILSCALE", "persona@ejemplo.com");
    const ajustes = resolver({});
    expect(ajustes.server?.host).toBe("127.0.0.1");
    expect(ajustes.server?.strictPort).toBe(true);
    expect(Object.keys(ajustes.server?.proxy ?? {}).sort()).toEqual(["/api", "/ws"]);
  });

  it("vite preview no hereda el proxy ni escucha fuera de 127.0.0.1", () => {
    vi.stubEnv("USUARIO_TAILSCALE", "persona@ejemplo.com");
    const ajustes = resolver({ mode: "production", isPreview: true });
    expect(ajustes.server?.proxy).toBeUndefined();
    expect(ajustes.preview?.proxy).toEqual({});
    expect(ajustes.preview?.host).toBe("127.0.0.1");
  });

  it("el build no monta proxy ni pide USUARIO_TAILSCALE", () => {
    vi.stubEnv("USUARIO_TAILSCALE", "");
    const ajustes = resolver({ command: "build", mode: "production" });
    expect(ajustes.server?.proxy).toBeUndefined();
  });

  it("en desarrollo sin USUARIO_TAILSCALE se niega a arrancar", () => {
    vi.stubEnv("USUARIO_TAILSCALE", "");
    expect(() => resolver({})).toThrow(/USUARIO_TAILSCALE/);
  });
});
