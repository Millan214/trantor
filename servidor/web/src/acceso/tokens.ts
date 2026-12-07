import { createHash, randomBytes } from "node:crypto";

const DIA_MS = 24 * 60 * 60 * 1000;
export const VIDA_MS = 30 * DIA_MS;
export const INACTIVIDAD_MS = 7 * DIA_MS;
export const FORMATO_TOKEN = /^s1\.[A-Za-z0-9_-]{43}$/;
export const FORMATO_ID = /^[A-Za-z0-9_-]{22}$/;

export function generarToken(): string {
  return `s1.${randomBytes(32).toString("base64url")}`;
}

export function generarId(): string {
  return randomBytes(16).toString("base64url");
}

export function hashDeToken(token: unknown): string | null {
  if (typeof token !== "string" || !FORMATO_TOKEN.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}
