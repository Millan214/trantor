import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { clavePublicaEnTexto } from "../firma.js";

export function generarClaves(rutaPrivada: string): string {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  writeFileSync(rutaPrivada, privateKey.export({ type: "pkcs8", format: "pem" }), { flag: "wx", mode: 0o600 });
  return clavePublicaEnTexto(publicKey);
}
