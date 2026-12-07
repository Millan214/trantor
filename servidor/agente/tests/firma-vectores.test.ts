import { test } from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey, sign } from "node:crypto";
import { CABECERA_FECHA, CABECERA_FIRMA, CABECERA_NONCE, firmarPeticion, leerClavePublica, verificarFirma } from "../src/firma.js";

const SECRETA_RFC = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const PUBLICA_RFC = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const FIRMA_RFC_VACIA =
  "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b";
const PUBLICA_EN_TEXTO = "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo";

const privada = createPrivateKey({
  key: { kty: "OKP", crv: "Ed25519", d: Buffer.from(SECRETA_RFC, "hex").toString("base64url"), x: Buffer.from(PUBLICA_RFC, "hex").toString("base64url") },
  format: "jwk",
});

interface Vector {
  descripcion: string;
  audiencia?: string;
  metodo: string;
  ruta: string;
  cuerpo: string;
  fecha: number;
  nonce: string;
  firma: string;
}

const VECTORES: Vector[] = [
  {
    descripcion: "GET /salud sin cuerpo",
    metodo: "GET",
    ruta: "/salud",
    cuerpo: "",
    fecha: 1_765_000_000_000,
    nonce: "AAAAAAAAAAAAAAAAAAAAAA",
    firma: "rtamxTW0rCouXYj6IcIuNfQkdzTI9PZeQK-W6CR00hf9CcF7kICj99uzb5YQtjg3B47Dr1w4IYcFosOQjS0XDA",
  },
  {
    descripcion: "GET /proyectos sin cuerpo",
    metodo: "GET",
    ruta: "/proyectos",
    cuerpo: "",
    fecha: 1_765_000_000_000,
    nonce: "AAAAAAAAAAAAAAAAAAAAAA",
    firma: "zXQucXRZL8bxOUtf2bRlH14CBFOpPojDLD7K-CsK3LUYuGlwC7GD7CUGBkM7RizeJrP5CjlOcypB8XPTURNECQ",
  },
  {
    descripcion: "POST con consulta y cuerpo UTF-8",
    metodo: "POST",
    ruta: "/conversacion?x=1",
    cuerpo: '{"texto":"hola, ñandú"}',
    fecha: 1_765_000_012_345,
    nonce: "abcdefghijklmnopqrstuv",
    firma: "9NeYosTYh8llSrglxwG_trL41chU-_PLJpsoymAAQ9wMAC67pAjVkLWBnjTXtZuRzmAyI398KeCAFFUiXVTbDg",
  },
  {
    descripcion: "audiencia web",
    audiencia: "web",
    metodo: "GET",
    ruta: "/salud",
    cuerpo: "",
    fecha: 1_765_000_000_000,
    nonce: "AAAAAAAAAAAAAAAAAAAAAA",
    firma: "r-ZCPVfMHlqjDkwZXpcAk3FyrMi_8TBAnF3UvAc8AS2ewwGvNwcUloRxVXLTWbX7wkf7n5DvY5sVHxMKLkmbAQ",
  },
];

test("la clave es la 1 de la RFC 8032", () => {
  assert.equal(sign(null, Buffer.alloc(0), privada).toString("hex"), FIRMA_RFC_VACIA);
});

test("la clave pública de la RFC se lee en texto", () => {
  const publica = leerClavePublica(PUBLICA_EN_TEXTO);
  assert.equal(Buffer.from(publica.export({ format: "jwk" }).x ?? "", "base64url").toString("hex"), PUBLICA_RFC);
});

for (const vector of VECTORES) {
  test(`trantor-v1 firma igual que siempre: ${vector.descripcion}`, () => {
    const cabeceras = firmarPeticion(privada, {
      metodo: vector.metodo,
      ruta: vector.ruta,
      cuerpo: vector.cuerpo,
      fecha: vector.fecha,
      nonce: vector.nonce,
      ...(vector.audiencia === undefined ? {} : { audiencia: vector.audiencia }),
    });
    assert.deepEqual(cabeceras, {
      [CABECERA_FECHA]: String(vector.fecha),
      [CABECERA_NONCE]: vector.nonce,
      [CABECERA_FIRMA]: vector.firma,
    });
  });

  test(`trantor-v1 verifica el vector fijo: ${vector.descripcion}`, () => {
    const peticion = {
      metodo: vector.metodo,
      ruta: vector.ruta,
      cuerpo: Buffer.from(vector.cuerpo, "utf8"),
      fecha: vector.fecha,
      nonce: vector.nonce,
      firma: vector.firma,
    };
    const publica = leerClavePublica(PUBLICA_EN_TEXTO);
    assert.equal(vector.audiencia === undefined ? verificarFirma(publica, peticion) : verificarFirma(publica, peticion, vector.audiencia), true);
  });
}

test("trantor-v1 no verifica un vector fijo con otra audiencia", () => {
  const [vector] = VECTORES;
  assert.ok(vector);
  const peticion = { metodo: vector.metodo, ruta: vector.ruta, cuerpo: Buffer.alloc(0), fecha: vector.fecha, nonce: vector.nonce, firma: vector.firma };
  assert.equal(verificarFirma(leerClavePublica(PUBLICA_EN_TEXTO), peticion, "web"), false);
});
