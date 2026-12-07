import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const PROTOCOLO = fileURLToPath(new URL("../servidor/web/src/protocolo.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [fileURLToPath(new URL(".", import.meta.url)), PROTOCOLO] } },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/preparacion.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
