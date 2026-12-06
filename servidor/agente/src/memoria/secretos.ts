const PATRONES = [
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\b[rs]k_(live|test)_[A-Za-z0-9]{16,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/,
  /\b[A-Fa-f0-9]{40,}\b/,
  /\b(password|contraseña|passwd|token|secret|secreto|clave|api[_-]?key)\s*[:=]\s*\S{8,}/i,
];

const TIRA_LARGA = /[A-Za-z0-9_+=-]{40,}/g;

function pareceAleatoria(tira: string): boolean {
  return /[0-9]/.test(tira) && /[A-Z]/.test(tira) && /[a-z]/.test(tira);
}

export function pareceSecreto(texto: string): boolean {
  if (PATRONES.some((patron) => patron.test(texto))) return true;
  return (texto.match(TIRA_LARGA) ?? []).some(pareceAleatoria);
}
