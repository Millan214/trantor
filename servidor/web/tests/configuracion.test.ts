import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { ErrorDeConfiguracion, leerConfiguracion } from "../src/configuracion.js";
import { clavePrivadaEnLinea } from "../src/clave-privada.js";

const AHORA = Date.parse("2026-12-06T12:00:00Z");
const CLAVE = clavePrivadaEnLinea(generateKeyPairSync("ed25519").privateKey);
const BASE: Record<string, string> = {
  CLAVE_PRIVADA_WEB: CLAVE,
  URL_AGENTE: "http://trantor.railway.internal:8090",
  USUARIO_TAILSCALE: "persona@example.com",
  ORIGEN_WEB: "https://giskard.tailnet-abc.ts.net",
};

function rechaza(entorno: Record<string, string | undefined>, variable: string, oculto?: string): void {
  assert.throws(() => leerConfiguracion(entorno, AHORA), (error: unknown) => {
    return error instanceof ErrorDeConfiguracion && error.message.includes(variable) && (oculto === undefined || !error.message.includes(oculto));
  });
}

test("escucha solo en 127.0.0.1:8080 y no hace caso de PORT ni HOST", () => {
  const configuracion = leerConfiguracion({ ...BASE, PORT: "3000", HOST: "0.0.0.0" }, AHORA);
  assert.deepEqual(configuracion.escucha, { direccion: "127.0.0.1", puerto: 8080 });
  assert.equal(configuracion.clavePrivada.asymmetricKeyType, "ed25519");
  assert.equal(configuracion.urlAgente, "http://trantor.railway.internal:8090");
  assert.equal(configuracion.usuarioTailscale, "persona@example.com");
  assert.equal(configuracion.origenWeb, "https://giskard.tailnet-abc.ts.net");
  assert.equal(configuracion.emparejamientoLibreHasta, null);
});

for (const variable of ["CLAVE_PRIVADA_WEB", "URL_AGENTE", "USUARIO_TAILSCALE", "ORIGEN_WEB"]) {
  test(`sin ${variable} se niega a arrancar`, () => rechaza({ ...BASE, [variable]: "" }, variable));
}

for (const [descripcion, mala] of [
  ["en PEM", "-----BEGIN PRIVATE KEY-----zqxw"],
  ["corta", "zqxw".repeat(5)],
  ["con salto de línea", `${CLAVE}\n`],
  ["de otro tipo", clavePrivadaEnLinea(generateKeyPairSync("x25519").privateKey)],
] as [string, string][]) {
  test(`una CLAVE_PRIVADA_WEB ${descripcion} se rechaza sin enseñar su valor`, () => {
    rechaza({ ...BASE, CLAVE_PRIVADA_WEB: mala }, "CLAVE_PRIVADA_WEB", mala.slice(0, 12));
  });
}

test("el mensaje de una clave mala no enseña la clave buena recortada", () => {
  rechaza({ ...BASE, CLAVE_PRIVADA_WEB: CLAVE.slice(0, -2) }, "CLAVE_PRIVADA_WEB", CLAVE.slice(0, 20));
});

for (const url of [
  "http://trantor.railway.internal:8090",
  "http://127.0.0.1:8090",
  "http://localhost:8090",
]) {
  test(`acepta URL_AGENTE ${url}`, () => {
    assert.equal(leerConfiguracion({ ...BASE, URL_AGENTE: url }, AHORA).urlAgente, url);
  });
}

for (const url of [
  "https://trantor.railway.internal:8090",
  "http://trantor.railway.internal:8090/",
  "http://trantor.railway.internal",
  "http://evil.example.com:8090",
  "http://user@trantor.railway.internal:8090",
  "http://169.254.169.254:80",
  "http://trantor.railway.internal:0",
  "http://trantor.railway.internal:99999",
]) {
  test(`rechaza URL_AGENTE ${url}`, () => rechaza({ ...BASE, URL_AGENTE: url }, "URL_AGENTE"));
}

for (const usuario of ["persona@example.com", "Persona.Dos+x@github", "a_b-c@passkey"]) {
  test(`acepta USUARIO_TAILSCALE ${usuario}`, () => {
    assert.equal(leerConfiguracion({ ...BASE, USUARIO_TAILSCALE: usuario }, AHORA).usuarioTailscale, usuario);
  });
}

for (const usuario of ["persona", "a@b, c@d", "per sona@example.com", "persóna@example.com", "@example.com"]) {
  test(`rechaza USUARIO_TAILSCALE ${JSON.stringify(usuario)}`, () => rechaza({ ...BASE, USUARIO_TAILSCALE: usuario }, "USUARIO_TAILSCALE"));
}

for (const origen of ["https://giskard.tailnet-abc.ts.net", "http://localhost:5173", "http://127.0.0.1:5173"]) {
  test(`acepta ORIGEN_WEB ${origen}`, () => {
    assert.equal(leerConfiguracion({ ...BASE, ORIGEN_WEB: origen }, AHORA).origenWeb, origen);
  });
}

for (const origen of [
  "https://giskard.tailnet-abc.ts.net/",
  "http://giskard.tailnet-abc.ts.net",
  "https://giskard.tailnet-abc.ts.net:8443/x",
  "*",
  "null",
  "https://GISKARD.ts.net",
]) {
  test(`rechaza ORIGEN_WEB ${origen}`, () => rechaza({ ...BASE, ORIGEN_WEB: origen }, "ORIGEN_WEB"));
}

test("EMPAREJAMIENTO_LIBRE_HASTA a menos de 60 minutos se acepta", () => {
  const hasta = "2026-12-06T12:45:00Z";
  assert.equal(leerConfiguracion({ ...BASE, EMPAREJAMIENTO_LIBRE_HASTA: hasta }, AHORA).emparejamientoLibreHasta, Date.parse(hasta));
});

test("EMPAREJAMIENTO_LIBRE_HASTA con zona horaria explícita se acepta", () => {
  const configuracion = leerConfiguracion({ ...BASE, EMPAREJAMIENTO_LIBRE_HASTA: "2026-12-06T13:30:00+01:00" }, AHORA);
  assert.equal(configuracion.emparejamientoLibreHasta, Date.parse("2026-12-06T12:30:00Z"));
});

for (const [descripcion, hasta] of [
  ["a más de 60 minutos", "2026-12-06T13:00:01Z"],
  ["sin zona horaria", "2026-12-06T12:30:00"],
  ["que no es una fecha", "mañana"],
  ["imposible", "2026-13-45T12:30:00Z"],
]) {
  test(`EMPAREJAMIENTO_LIBRE_HASTA ${descripcion} se rechaza`, () => rechaza({ ...BASE, EMPAREJAMIENTO_LIBRE_HASTA: hasta }, "EMPAREJAMIENTO_LIBRE_HASTA"));
}

test("EMPAREJAMIENTO_LIBRE_HASTA ya pasada no abre nada", () => {
  const configuracion = leerConfiguracion({ ...BASE, EMPAREJAMIENTO_LIBRE_HASTA: "2026-12-06T11:00:00Z" }, AHORA);
  assert.equal(configuracion.emparejamientoLibreHasta, null);
});

for (const variable of [
  "SECRETO_AGENTE",
  "CLAVE_PUBLICA_WEB",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GITHUB_TOKEN_BOVEDA",
  "TS_AUTHKEY",
]) {
  test(`se niega a arrancar si ${variable} está puesta, sin enseñar su valor`, () => {
    rechaza({ ...BASE, [variable]: "zqxw-secreto" }, variable, "zqxw");
  });
}

for (const variable of ["RAILWAY_ENVIRONMENT", "RAILWAY_ENVIRONMENT_NAME", "RAILWAY_PROJECT_ID", "RAILWAY_SERVICE_ID"]) {
  test(`en Railway (${variable}) escucha por TCP solo en 127.0.0.1:8080, aunque haya SOCKET_WEB, PORT o HOST`, () => {
    const entorno = { ...BASE, [variable]: "production", SOCKET_WEB: "/run/web/web.sock", PORT: "3000", HOST: "::" };
    assert.deepEqual(leerConfiguracion(entorno, AHORA).escucha, { direccion: "127.0.0.1", puerto: 8080 });
  });
}

const CLAVE_STT = "sk_zqxw0123456789abcdefABCDEF_-";

test("sin CLAVE_ELEVENLABS_STT arranca sin transcriptor y con 10 minutos diarios", () => {
  assert.deepEqual(leerConfiguracion(BASE, AHORA).transcripcion, { clave: null, minutosDiarios: 10 });
});

test("con CLAVE_ELEVENLABS_STT y MINUTOS_STT_DIARIOS los lee", () => {
  const configuracion = leerConfiguracion({ ...BASE, CLAVE_ELEVENLABS_STT: CLAVE_STT, MINUTOS_STT_DIARIOS: "25" }, AHORA);
  assert.deepEqual(configuracion.transcripcion, { clave: CLAVE_STT, minutosDiarios: 25 });
});

for (const minutos of ["1", "120"]) {
  test(`acepta MINUTOS_STT_DIARIOS ${minutos}`, () => {
    assert.equal(leerConfiguracion({ ...BASE, MINUTOS_STT_DIARIOS: minutos }, AHORA).transcripcion.minutosDiarios, Number(minutos));
  });
}

for (const minutos of ["0", "121", "1.5", "diez", "-3", "010", " 5"]) {
  test(`rechaza MINUTOS_STT_DIARIOS ${JSON.stringify(minutos)}`, () => rechaza({ ...BASE, MINUTOS_STT_DIARIOS: minutos }, "MINUTOS_STT_DIARIOS"));
}

for (const [descripcion, mala] of [
  ["corta", "zqxw12345"],
  ["larga", `zqxw${"a".repeat(200)}`],
  ["con espacios", "zqxw 0123456789abcdefgh"],
  ["con salto de línea", `${CLAVE_STT}\n`],
  ["con comillas", `"zqxw0123456789abcdefgh"`],
] as [string, string][]) {
  test(`una CLAVE_ELEVENLABS_STT ${descripcion} se rechaza sin enseñar su valor`, () => {
    rechaza({ ...BASE, CLAVE_ELEVENLABS_STT: mala }, "CLAVE_ELEVENLABS_STT", "zqxw");
  });
}

const CLAVE_TTS = "sk_zqxwTTS0123456789abcdefABCDEF";
const VOZ = "21m00Tcm4TlvDq8ikWAM";

test("sin CLAVE_ELEVENLABS_TTS arranca sin síntesis y con 3000 caracteres diarios", () => {
  assert.deepEqual(leerConfiguracion(BASE, AHORA).sintesis, { clave: null, voz: null, caracteresDiarios: 3000 });
});

test("con CLAVE_ELEVENLABS_TTS, VOZ_ELEVENLABS y CARACTERES_TTS_DIARIOS los lee", () => {
  const configuracion = leerConfiguracion({ ...BASE, CLAVE_ELEVENLABS_TTS: CLAVE_TTS, VOZ_ELEVENLABS: VOZ, CARACTERES_TTS_DIARIOS: "5000" }, AHORA);
  assert.deepEqual(configuracion.sintesis, { clave: CLAVE_TTS, voz: VOZ, caracteresDiarios: 5000 });
});

test("CLAVE_ELEVENLABS_TTS sin VOZ_ELEVENLABS se rechaza sin enseñar la clave", () => {
  rechaza({ ...BASE, CLAVE_ELEVENLABS_TTS: CLAVE_TTS }, "VOZ_ELEVENLABS", "zqxw");
});

test("CLAVE_ELEVENLABS_TTS igual que CLAVE_ELEVENLABS_STT se rechaza sin enseñar ninguna", () => {
  rechaza({ ...BASE, CLAVE_ELEVENLABS_TTS: CLAVE_TTS, CLAVE_ELEVENLABS_STT: CLAVE_TTS, VOZ_ELEVENLABS: VOZ }, "CLAVE_ELEVENLABS_TTS", "zqxw");
});

for (const [descripcion, mala] of [
  ["corta", "zqxw12345"],
  ["larga", `zqxw${"a".repeat(200)}`],
  ["con espacios", "zqxw 0123456789abcdefgh"],
  ["con salto de línea", `${CLAVE_TTS}\n`],
  ["con comillas", `"zqxw0123456789abcdefgh"`],
] as [string, string][]) {
  test(`una CLAVE_ELEVENLABS_TTS ${descripcion} se rechaza sin enseñar su valor`, () => {
    rechaza({ ...BASE, CLAVE_ELEVENLABS_TTS: mala, VOZ_ELEVENLABS: VOZ }, "CLAVE_ELEVENLABS_TTS", "zqxw");
  });
}

for (const mala of ["zqxw", "zqxw0123456789ab-", "zqxw 0123456789abcd", `zqxw${"a".repeat(40)}`, "zqxw0123456789ab/..", "zqxw0123456789abñ"]) {
  test(`VOZ_ELEVENLABS ${JSON.stringify(mala)} se rechaza sin enseñar su valor`, () => {
    rechaza({ ...BASE, CLAVE_ELEVENLABS_TTS: CLAVE_TTS, VOZ_ELEVENLABS: mala }, "VOZ_ELEVENLABS", "zqxw");
  });
}

for (const caracteres of ["100", "20000"]) {
  test(`acepta CARACTERES_TTS_DIARIOS ${caracteres}`, () => {
    assert.equal(leerConfiguracion({ ...BASE, CARACTERES_TTS_DIARIOS: caracteres }, AHORA).sintesis.caracteresDiarios, Number(caracteres));
  });
}

for (const caracteres of ["99", "20001", "0", "1.5", "mil", "-300", "0300", " 300", "100000"]) {
  test(`rechaza CARACTERES_TTS_DIARIOS ${JSON.stringify(caracteres)}`, () => rechaza({ ...BASE, CARACTERES_TTS_DIARIOS: caracteres }, "CARACTERES_TTS_DIARIOS"));
}
