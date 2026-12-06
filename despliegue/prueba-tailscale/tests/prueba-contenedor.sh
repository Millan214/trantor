#!/bin/sh
set -u

export MSYS_NO_PATHCONV=1

DIRECTORIO_PRUEBA="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
IMAGEN="trantor-prueba-tailscale:prueba"
CONTENEDOR="trantor-prueba-tailscale-$$"
CLAVE_FALSA="tskey-auth-kfalsa-QueNoDebeSalir"
FALLOS=0

aprobar() { echo "ok    $1"; }
suspender() { echo "FALLO $1"; FALLOS=$((FALLOS + 1)); }
menciona() { printf '%s\n' "$1" | grep -qF -- "$2"; }

limpiar() { docker rm -f "$CONTENEDOR" >/dev/null 2>&1; }
trap limpiar EXIT

if ! docker build -q -t "$IMAGEN" "$DIRECTORIO_PRUEBA" >/dev/null; then
  echo "FALLO la imagen no se construye"
  exit 1
fi

salida="$(docker run --rm "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" "TS_AUTHKEY"; then
  aprobar "se niega a arrancar sin TS_AUTHKEY"
else
  suspender "sin TS_AUTHKEY: código $codigo, salida: $salida"
fi

for mala in "tskey-api-kabc-def" "otra-cosa" "tskey-auth-k abc" "tskey-auth-k'abc"; do
  salida="$(docker run --rm -e TS_AUTHKEY="$mala" "$IMAGEN" 2>&1)"
  codigo=$?
  if [ "$codigo" -eq 64 ] && ! menciona "$salida" "$mala"; then
    aprobar "rechaza una clave que no es de autenticación ($mala) sin enseñarla"
  else
    suspender "con TS_AUTHKEY=$mala: código $codigo, salida: $salida"
  fi
done

for variable in TS_FUNNEL TS_SERVE_CONFIG TS_DEST_IP TS_EXTRA_ARGS; do
  salida="$(docker run --rm -e TS_AUTHKEY="$CLAVE_FALSA" -e "$variable=1" "$IMAGEN" 2>&1)"
  codigo=$?
  if [ "$codigo" -eq 64 ] && menciona "$salida" "$variable"; then
    aprobar "se niega a arrancar con $variable"
  else
    suspender "con $variable: código $codigo, salida: $salida"
  fi
done

usuario="$(docker run --rm --entrypoint id "$IMAGEN" -u 2>/dev/null)"
if [ -n "$usuario" ] && [ "$usuario" != "0" ]; then
  aprobar "la imagen corre sin root (uid $usuario)"
else
  suspender "la imagen corre como root o no arranca: '$usuario'"
fi

if docker run --rm --entrypoint sh "$IMAGEN" -c 'command -v tailscale && command -v tailscaled' >/dev/null 2>&1; then
  aprobar "la imagen trae tailscale y tailscaled"
else
  suspender "faltan tailscale o tailscaled en la imagen"
fi

if ! docker run -d --name "$CONTENEDOR" --entrypoint node "$IMAGEN" servidor.mjs >/dev/null; then
  echo "FALLO el servidor de prueba no arranca"
  exit 1
fi

pedir() {
  docker exec "$CONTENEDOR" node -e '
    const [ruta, metodo] = process.argv.slice(1);
    const intentar = (n) => fetch("http://127.0.0.1:8080" + ruta, { method: metodo, redirect: "manual" })
      .then((r) => console.log(r.status + " " + (r.headers.get("content-type") || "") + " | " + (r.headers.get("content-security-policy") || "")))
      .catch((e) => (n > 0 ? new Promise((h) => setTimeout(h, 200)).then(() => intentar(n - 1)) : console.log("error " + e.message)));
    intentar(25);
  ' "$1" "${2:-GET}" 2>&1
}

respuesta="$(pedir /)"
if menciona "$respuesta" "200 text/html" && menciona "$respuesta" "default-src 'self'"; then
  aprobar "sirve la página con una CSP estricta"
else
  suspender "la página principal: $respuesta"
fi

respuesta="$(pedir /manifest.webmanifest)"
if menciona "$respuesta" "200 application/manifest+json"; then
  aprobar "sirve el manifiesto con su tipo"
else
  suspender "el manifiesto: $respuesta"
fi

respuesta="$(pedir /sw.js)"
if menciona "$respuesta" "200 text/javascript"; then
  aprobar "sirve el service worker"
else
  suspender "el service worker: $respuesta"
fi

for ruta in /servidor.mjs /../servidor.mjs /%2e%2e/servidor.mjs /etc/passwd /no-existe; do
  respuesta="$(pedir "$ruta")"
  if menciona "$respuesta" "404"; then
    aprobar "no sirve $ruta"
  else
    suspender "$ruta: $respuesta"
  fi
done

respuesta="$(pedir / POST)"
if menciona "$respuesta" "405"; then
  aprobar "solo acepta GET"
else
  suspender "POST /: $respuesta"
fi

docker rm -f "$CONTENEDOR" >/dev/null 2>&1
if ! docker run -d --name "$CONTENEDOR" --user root --entrypoint sh "$IMAGEN" -c 'rm /app/publico/app.js && exec su -s /bin/sh prueba -c "node /app/servidor.mjs"' >/dev/null; then
  echo "FALLO el servidor de prueba no arranca sin app.js"
  exit 1
fi
respuesta="$(pedir /app.js)"
respuesta_despues="$(pedir /)"
if menciona "$respuesta" "500" && menciona "$respuesta_despues" "200 text/html"; then
  aprobar "un archivo que falta da 500 y el servidor sigue vivo"
else
  suspender "sin app.js: $respuesta / después: $respuesta_despues"
fi

if docker run --rm --entrypoint sh "$IMAGEN" -c 'grep -q -- "--state=mem:" /usr/local/bin/arrancar-prueba' >/dev/null 2>&1; then
  aprobar "el nodo entra siempre como efímero"
else
  suspender "el arranque no fuerza un nodo efímero"
fi

escucha="$(docker exec "$CONTENEDOR" sh -c 'cat /proc/net/tcp /proc/net/tcp6 2>/dev/null' | awk '$4 == "0A" { print $2 }')"
if [ -n "$escucha" ] && ! printf '%s\n' "$escucha" | grep -qv -e '^0100007F:' -e '^00000000000000000000000001000000:'; then
  aprobar "el servidor escucha solo en localhost"
else
  suspender "el servidor escucha fuera de localhost: $escucha"
fi

if docker run --rm --entrypoint sh "$IMAGEN" -c 'grep -q funnel /usr/local/bin/arrancar-prueba' >/dev/null 2>&1; then
  suspender "el arranque menciona funnel"
else
  aprobar "el arranque no usa funnel"
fi

if [ "$FALLOS" -ne 0 ]; then
  echo "$FALLOS pruebas fallidas"
  exit 1
fi
echo "todas las pruebas pasan"
