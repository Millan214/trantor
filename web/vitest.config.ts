import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const PROTOCOLO = resolve(process.cwd(), "../servidor/web/src/protocolo.ts");

export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [process.cwd(), PROTOCOLO] } },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/preparacion.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
