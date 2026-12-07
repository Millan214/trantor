import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import type { ProxyOptions } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const SERVIDOR_LOCAL = "http://127.0.0.1:8080";
const CABECERA_IDENTIDAD = "tailscale-user-login";
const SOLO_ESTE_EQUIPO = "127.0.0.1";

function proxyDeDesarrollo(usuario: string): Record<string, ProxyOptions> {
  return {
    "/api": {
      target: SERVIDOR_LOCAL,
      configure: (proxy) => {
        proxy.on("proxyReq", (peticion) => peticion.setHeader(CABECERA_IDENTIDAD, usuario));
      },
    },
    "/ws": {
      target: SERVIDOR_LOCAL,
      ws: true,
      configure: (proxy) => {
        proxy.on("proxyReqWs", (peticion) => peticion.setHeader(CABECERA_IDENTIDAD, usuario));
      },
    },
  };
}

export default defineConfig(({ command, mode, isPreview }) => {
  const raiz = process.cwd();
  const protocolo = resolve(raiz, "../servidor/web/src/protocolo.ts");
  const desarrollo = command === "serve" && mode === "development" && isPreview !== true;
  const usuario = desarrollo ? (loadEnv(mode, raiz, "").USUARIO_TAILSCALE ?? "") : "";
  if (desarrollo && usuario === "") {
    throw new Error("Falta USUARIO_TAILSCALE: el proxy de desarrollo la pone en la cabecera Tailscale-User-Login");
  }
  return {
    plugins: [
      react(),
      VitePWA({
        injectRegister: "script",
        registerType: "autoUpdate",
        manifest: {
          name: "Giskard",
          short_name: "Giskard",
          lang: "es",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#0b1020",
          theme_color: "#0b1020",
          icons: [
            { src: "/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,png,webmanifest}"],
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api(\/|$)/, /^\/ws(\/|$)/],
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: { assetsInlineLimit: 0, sourcemap: false },
    server: {
      host: SOLO_ESTE_EQUIPO,
      strictPort: true,
      fs: { allow: [searchForWorkspaceRoot(raiz), protocolo] },
      ...(desarrollo ? { proxy: proxyDeDesarrollo(usuario) } : {}),
    },
    preview: { host: SOLO_ESTE_EQUIPO, strictPort: true, proxy: {} },
  };
});
