import { describe, expect, it } from "vitest";
import { problemasDeHtml, problemasDeJs } from "../herramientas/comprobar-dist.ts";

describe("problemasDeHtml", () => {
  it("acepta scripts y hojas de estilo externos", () => {
    const html = '<html><head><script type="module" crossorigin src="/assets/a.js"></script><link rel="stylesheet" href="/assets/a.css"><script id="vite-plugin-pwa:register-sw" src="/registerSW.js"></script></head><body><div id="raiz"></div></body></html>';
    expect(problemasDeHtml(html)).toEqual([]);
  });

  it("señala scripts en línea", () => {
    expect(problemasDeHtml("<script>alert(1)</script>")).toEqual(["script en línea"]);
  });

  it("señala estilos en línea, atributos style y manejadores de eventos", () => {
    const problemas = problemasDeHtml('<style>a{}</style><p style="color:red" onclick="x()">a</p>');
    expect(problemas).toEqual(["elemento style", "atributo style", "manejador de eventos en línea"]);
  });

  it("señala URLs javascript:", () => {
    expect(problemasDeHtml('<a href="javascript:void 0">a</a>')).toEqual(["URL javascript:"]);
  });
});

describe("problemasDeJs", () => {
  it("acepta JavaScript sin evaluación dinámica", () => {
    expect(problemasDeJs("const a = 1; navigator.serviceWorker.register('/sw.js');")).toEqual([]);
  });

  it("señala eval y new Function, que la CSP bloquearía", () => {
    expect(problemasDeJs("eval('1')")).toEqual(["eval"]);
    expect(problemasDeJs("const f = new Function('return 1')")).toEqual(["new Function"]);
  });

  it("señala elementos style creados desde JavaScript, que la CSP bloquearía", () => {
    expect(problemasDeJs('X.jsx("style",{children:a})')).toEqual(["elemento style desde JS"]);
    expect(problemasDeJs("te('style', { children: css })")).toEqual(["elemento style desde JS"]);
    expect(problemasDeJs("(0,n.jsx)(`style`,{children:a})")).toEqual(["elemento style desde JS"]);
    expect(problemasDeJs('n.style.setProperty("--a", "1"); jsx("canvas", { style: s }); np(r,`style`,i)')).toEqual([]);
  });
});
