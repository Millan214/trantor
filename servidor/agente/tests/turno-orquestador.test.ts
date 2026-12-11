import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OrquestadorDeTurnos } from "../src/turno/orquestador.js";
import type { CopiaDeLaBoveda, DependenciasDelOrquestador } from "../src/turno/orquestador.js";
import type { PeticionDeTurno } from "../src/turno/protocolo.js";
import type { ResultadoDeGuardado, ResultadoDeSincronizacion } from "../src/boveda/git.js";
import type { ResultadoDelLanzador } from "../src/claude/lanzador.js";

const PETICION: PeticionDeTurno = {
  id: "abcd1234-9a4d-4c7e-8f1a-2b3c4d5e6f70",
  dispositivo: "AbCdEfGhIjKlMnOpQrSt_-",
  proyecto: null,
  texto: "Texto privado que no debe salir en el registro",
  origen: "voz",
};
const SALIDA_OK = JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "Lo he apuntado.", num_turns: 3, total_cost_usd: 0.04 });

let base: string;
let raiz: string;

before(async () => {
  base = await mkdtemp(join(tmpdir(), "trantor orquestador "));
  raiz = join(base, "boveda");
  await mkdir(join(raiz, "01 Projects", "Trantor"), { recursive: true });
  await mkdir(join(base, "fuera"));
  await symlink(join(base, "fuera"), join(raiz, "01 Projects", "Enlace"));
});

after(async () => {
  await rm(base, { recursive: true, force: true });
});

interface Falsos {
  llamadas: string[];
  lineas: string[];
  entradas: string[];
  costes: number[];
  dependencias: DependenciasDelOrquestador;
}

function falsos(cambios: {
  sincronizar?: ResultadoDeSincronizacion;
  guardado?: ResultadoDeGuardado;
  lanzar?: (entrada: string, senal: AbortSignal) => Promise<ResultadoDelLanzador>;
  reservar?: number | null;
  raiz?: string;
} = {}): Falsos {
  const llamadas: string[] = [];
  const lineas: string[] = [];
  const entradas: string[] = [];
  const costes: number[] = [];
  let reloj = 1_000_000;
  const boveda: CopiaDeLaBoveda = {
    recuperar: async () => {
      llamadas.push("recuperar");
      return "lista";
    },
    sincronizar: async () => {
      llamadas.push("sincronizar");
      return cambios.sincronizar ?? "al-dia";
    },
    guardarCambios: async (id) => {
      llamadas.push(`guardar ${id}`);
      return cambios.guardado ?? { estado: "guardado", archivos: ["00 Inbox/Idea.md"], rechazados: 0 };
    },
  };
  return {
    llamadas,
    lineas,
    entradas,
    costes,
    dependencias: {
      raizBoveda: cambios.raiz ?? raiz,
      boveda,
      cupo: {
        reservar: async () => {
          llamadas.push("reservar");
          return cambios.reservar === undefined ? 7 : cambios.reservar;
        },
        anotarCoste: async (costeUsd) => {
          costes.push(costeUsd);
        },
      },
      lanzar: async (entrada, senal) => {
        llamadas.push("lanzar");
        entradas.push(entrada);
        reloj += 1_500;
        return cambios.lanzar === undefined ? { tipo: "terminado", codigo: 0, salida: SALIDA_OK, bytesError: 10 } : cambios.lanzar(entrada, senal);
      },
      registrar: (linea) => lineas.push(linea),
      ahora: () => (reloj += 10),
    },
  };
}

function registro(lineas: string[]): Record<string, unknown> {
  assert.equal(lineas.length, 1);
  const linea = lineas[0] ?? "";
  assert.ok(linea.startsWith("turno: "));
  return JSON.parse(linea.slice("turno: ".length)) as Record<string, unknown>;
}

test("un turno correcto sincroniza, lanza, guarda y responde", async () => {
  const { llamadas, lineas, entradas, costes, dependencias } = falsos();
  const salida = await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal);
  assert.deepEqual(salida, { codigo: 200, respuesta: { texto: "Lo he apuntado.", archivos: ["00 Inbox/Idea.md"], aviso: null } });
  assert.deepEqual(llamadas, ["recuperar", "sincronizar", "reservar", "lanzar", `guardar ${PETICION.id}`]);
  assert.doesNotMatch(entradas[0] ?? "", /proyecto=/);
  assert.match(entradas[0] ?? "", /Texto privado que no debe salir en el registro/);
  assert.deepEqual(costes, [0.04]);
  const linea = registro(lineas);
  assert.deepEqual(Object.keys(linea), ["id", "ms", "claudeMs", "turnos", "salida", "git", "guardado", "archivos", "rechazados", "proyecto", "costeUsd", "hoy"]);
  assert.equal(linea.id, "abcd1234");
  assert.equal(linea.salida, "ok");
  assert.equal(linea.git, "al-dia");
  assert.equal(linea.turnos, 3);
  assert.equal(linea.archivos, 1);
  assert.equal(linea.proyecto, false);
  assert.equal(linea.hoy, 7);
  assert.ok(typeof linea.claudeMs === "number" && linea.claudeMs >= 1_500);
  assert.doesNotMatch(lineas[0] ?? "", /privado|apuntado|Idea/);
});

test("con proyecto existente lo pasa al prompt", async () => {
  const { entradas, lineas, dependencias } = falsos();
  const salida = await new OrquestadorDeTurnos(dependencias).atender({ ...PETICION, proyecto: "Trantor" }, new AbortController().signal);
  assert.equal(salida.codigo, 200);
  assert.match(entradas[0] ?? "", / proyecto="Trantor">$/m);
  assert.equal(registro(lineas).proyecto, true);
});

for (const proyecto of ["No existe", "Enlace"]) {
  test(`un proyecto que no es una carpeta real (${proyecto}) responde 422 sin lanzar nada`, async () => {
    const { llamadas, dependencias } = falsos();
    const salida = await new OrquestadorDeTurnos(dependencias).atender({ ...PETICION, proyecto }, new AbortController().signal);
    assert.deepEqual(salida, { codigo: 422 });
    assert.deepEqual(llamadas, []);
  });
}

test("sin bóveda responde 503", async () => {
  const { llamadas, dependencias } = falsos({ raiz: join(base, "no-existe") });
  assert.deepEqual(await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal), { codigo: 503 });
  assert.deepEqual(llamadas, []);
});

test("por encima del tope diario responde 429", async () => {
  const { llamadas, dependencias } = falsos({ reservar: null });
  assert.deepEqual(await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal), { codigo: 429 });
  assert.deepEqual(llamadas, ["recuperar", "sincronizar", "reservar"]);
});

test("si se cancela mientras sincroniza, no gasta cupo ni lanza claude", async () => {
  const controlador = new AbortController();
  const { llamadas, lineas, dependencias } = falsos();
  dependencias.boveda.sincronizar = async () => {
    llamadas.push("sincronizar");
    controlador.abort();
    return "al-dia";
  };
  const salida = await new OrquestadorDeTurnos(dependencias).atender(PETICION, controlador.signal);
  assert.equal(salida.respuesta, undefined);
  assert.deepEqual(llamadas, ["recuperar", "sincronizar"]);
  const linea = registro(lineas);
  assert.equal(linea.salida, "cancelado");
  assert.equal(linea.claudeMs, 0);
  assert.equal(linea.hoy, null);
});

test("un segundo turno mientras hay uno en marcha responde 409", async () => {
  let soltar: (resultado: ResultadoDelLanzador) => void = () => undefined;
  let avisar: () => void = () => undefined;
  const enClaude = new Promise<void>((resolver) => (avisar = resolver));
  let lanzados = 0;
  const { dependencias } = falsos({
    lanzar: () => {
      lanzados += 1;
      if (lanzados > 1) return Promise.resolve({ tipo: "terminado", codigo: 0, salida: SALIDA_OK, bytesError: 0 });
      return new Promise((resolver) => {
        soltar = resolver;
        avisar();
      });
    },
  });
  const orquestador = new OrquestadorDeTurnos(dependencias);
  const primero = orquestador.atender(PETICION, new AbortController().signal);
  await enClaude;
  assert.deepEqual(await orquestador.atender(PETICION, new AbortController().signal), { codigo: 409 });
  soltar({ tipo: "terminado", codigo: 0, salida: SALIDA_OK, bytesError: 0 });
  assert.equal((await primero).codigo, 200);
  assert.equal((await orquestador.atender(PETICION, new AbortController().signal)).codigo, 200);
});

test("el plazo de claude responde 504 y guarda igualmente", async () => {
  const { llamadas, lineas, dependencias } = falsos({ lanzar: async () => ({ tipo: "plazo" }) });
  assert.deepEqual(await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal), { codigo: 504 });
  assert.ok(llamadas.includes(`guardar ${PETICION.id}`));
  assert.equal(registro(lineas).salida, "tiempo");
});

test("al cancelar guarda igualmente y registra cancelado", async () => {
  const controlador = new AbortController();
  const { llamadas, lineas, dependencias } = falsos({
    lanzar: async (_entrada, senal) => {
      controlador.abort();
      assert.equal(senal.aborted, true);
      return { tipo: "cancelado" };
    },
  });
  const salida = await new OrquestadorDeTurnos(dependencias).atender(PETICION, controlador.signal);
  assert.equal(salida.respuesta, undefined);
  assert.equal(llamadas.at(-1), `guardar ${PETICION.id}`);
  assert.equal(registro(lineas).salida, "cancelado");
});

for (const [nombre, lanzado, salidaRegistro] of [
  ["salida ilegible", { tipo: "terminado", codigo: 0, salida: "no es json", bytesError: 0 }, "error"],
  ["error de claude", { tipo: "terminado", codigo: 1, salida: JSON.stringify({ type: "result", is_error: true, result: "x" }), bytesError: 0 }, "error"],
  ["salida demasiado grande", { tipo: "demasiado-grande" }, "error"],
  ["claude no se lanza", { tipo: "no-lanzado" }, "error"],
] as const) {
  test(`${nombre} responde 502 y guarda igualmente`, async () => {
    const { llamadas, lineas, dependencias } = falsos({ lanzar: async () => lanzado });
    assert.deepEqual(await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal), { codigo: 502 });
    assert.ok(llamadas.includes(`guardar ${PETICION.id}`));
    assert.equal(registro(lineas).salida, salidaRegistro);
  });
}

test("error_max_turns responde 200 con el texto fijo", async () => {
  const salidaMax = JSON.stringify({ type: "result", subtype: "error_max_turns", is_error: true, num_turns: 8 });
  const { lineas, dependencias } = falsos({ lanzar: async () => ({ tipo: "terminado", codigo: 1, salida: salidaMax, bytesError: 0 }) });
  const salida = await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal);
  assert.equal(salida.codigo, 200);
  assert.equal(salida.respuesta?.texto, "No he podido terminar en los pasos permitidos.");
  assert.equal(registro(lineas).salida, "max-turnos");
});

const CASOS_DE_AVISO: [string, Parameters<typeof falsos>[0], string][] = [
  ["conflicto", { sincronizar: "conflicto" }, "conflicto"],
  ["sin red", { sincronizar: "sin-red" }, "sin-sincronizar"],
  ["sin token", { sincronizar: "sin-token" }, "sin-sincronizar"],
  ["rechazados", { guardado: { estado: "guardado", archivos: [], rechazados: 2 } }, "rechazado"],
  ["commit fallido", { sincronizar: "conflicto", guardado: { estado: "fallido", archivos: [], rechazados: 0 } }, "sin-guardar"],
];

for (const [nombre, cambios, aviso] of CASOS_DE_AVISO) {
  test(`el aviso con ${nombre} es ${aviso}`, async () => {
    const { dependencias } = falsos(cambios);
    const salida = await new OrquestadorDeTurnos(dependencias).atender(PETICION, new AbortController().signal);
    assert.equal(salida.respuesta?.aviso, aviso);
  });
}

test("si el registro o el cupo fallan, el turno se libera", async () => {
  const { dependencias } = falsos();
  const orquestador = new OrquestadorDeTurnos({
    ...dependencias,
    cupo: {
      reservar: async () => {
        throw new Error("disco lleno");
      },
      anotarCoste: async () => undefined,
    },
  });
  await assert.rejects(orquestador.atender(PETICION, new AbortController().signal));
  const otro = new OrquestadorDeTurnos(dependencias);
  assert.equal((await otro.atender(PETICION, new AbortController().signal)).codigo, 200);
  await assert.rejects(orquestador.atender(PETICION, new AbortController().signal), /disco lleno/);
});
