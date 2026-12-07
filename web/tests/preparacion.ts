import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => null });
