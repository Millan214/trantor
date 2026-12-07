#!/bin/sh
set -u

export MSYS_NO_PATHCONV=1

DIRECTORIO_WEB="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
RAIZ="$(cd "$(dirname "$0")/../../.." && { pwd -W 2>/dev/null || pwd; })"
IMAGEN="trantor-web:prueba"
IMAGEN_FALSA="trantor-web:prueba-falso"
CONTENEDOR="trantor-web-prueba-$$"
VOLUMEN="trantor-web-prueba-$$"
CLAVE_TS_FALSA="tskey-auth-kfalsa-QueNoDebeSalir0123"
SECRETO_FALSO="secreto_falso_que_no_debe_salir-0123456789abcdef"
CLAVE_STT_FALSA="sk_clave_stt_falsa_QueNoDebeSalir0123456789"
CLAVE_TTS_FALSA="sk_clave_tts_falsa_QueNoDebeSalir0123456789"
VOZ_FALSA="VozFalsaDePrueba0123"
NODE_WEB="node /opt/web/dist/web/src/principal.js"
FALLOS=0
unset TS_AUTHKEY TS_HOSTNAME EMPAREJAMIENTO_LIBRE_HASTA CLAVE_ELEVENLABS_STT MINUTOS_STT_DIARIOS CLAVE_ELEVENLABS_TTS VOZ_ELEVENLABS CARACTERES_TTS_DIARIOS

aprobar() { echo "ok    $1"; }
suspender() { echo "FALLO $1"; FALLOS=$((FALLOS + 1)); }
contiene() { printf '%s\n' "$1" | grep -qxF -- "$2"; }
menciona() { printf '%s\n' "$1" | grep -qF -- "$2"; }

limpiar() {
  docker rm -f "$CONTENEDOR" >/dev/null 2>&1
  docker volume rm "$VOLUMEN" "$VOLUMEN-enlace" "$VOLUMEN-root" >/dev/null 2>&1
}
trap limpiar EXIT

if ! docker build -q -t "$IMAGEN" -f "$DIRECTORIO_WEB/Dockerfile" "$RAIZ" >/dev/null; then
  echo "FALLO la imagen no se construye"
  exit 1
fi
aprobar "la imagen se construye"

if ! printf 'FROM %s\nCOPY tailscale-falso.sh /usr/local/bin/tailscale\nCOPY tailscale-falso.sh /usr/local/bin/tailscaled\nRUN chmod 0755 /usr/local/bin/tailscale /usr/local/bin/tailscaled\n' "$IMAGEN" \
  | docker build -q -t "$IMAGEN_FALSA" -f - "$DIRECTORIO_WEB/tests" >/dev/null; then
  echo "FALLO la imagen con tailscale simulado no se construye"
  exit 1
fi

CLAVE_PRIVADA_WEB="$(docker run --rm --entrypoint node "$IMAGEN" -e "process.stdout.write(require('node:crypto').generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url'))")"
URL_AGENTE="http://agente-falso.railway.internal:8090"
USUARIO_TAILSCALE="persona@example.com"
export CLAVE_PRIVADA_WEB URL_AGENTE USUARIO_TAILSCALE
if [ "${#CLAVE_PRIVADA_WEB}" -ne 64 ]; then
  echo "FALLO no se genera la clave privada de prueba"
  exit 1
fi

ejecutar() {
  imagen="$1"
  shift
  docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE "$@" "$imagen"
}

esperar_escucha() {
  for _ in $(seq 60); do
    if docker logs "$1" 2>&1 | grep -q "web: escuchando"; then
      return 0
    fi
    if [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" != "true" ]; then
      return 1
    fi
    sleep 0.5
  done
  return 1
}

for variable in RAILWAY_PUBLIC_DOMAIN RAILWAY_TCP_PROXY_DOMAIN RAILWAY_TCP_PROXY_PORT RAILWAY_TCP_APPLICATION_PORT \
  TS_FUNNEL TS_SERVE_CONFIG TS_DEST_IP TS_EXTRA_ARGS TS_DEBUG_FAKE TS_PERMIT_CERT_UID TS_LOG_TARGET TAILSCALE_USE_WIP_CODE \
  NODE_OPTIONS LD_PRELOAD LD_LIBRARY_PATH HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy \
  CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY GITHUB_TOKEN GITHUB_TOKEN_LECTURA GITHUB_TOKEN_ESCRITURA GH_TOKEN SECRETO_AGENTE CLAVE_PUBLICA_WEB; do
  salida="$(ejecutar "$IMAGEN" -e TS_AUTHKEY="$CLAVE_TS_FALSA" -e "$variable=$SECRETO_FALSO" 2>&1)"
  codigo=$?
  salida="$(printf '%s\n' "$salida" | grep -v '^ERROR: ld.so: ')"
  if [ "$codigo" -eq 64 ] && menciona "$salida" "$variable" && ! menciona "$salida" "$SECRETO_FALSO" && ! menciona "$salida" "$CLAVE_TS_FALSA"; then
    aprobar "se niega a arrancar con $variable y no enseña su valor"
  else
    suspender "con $variable: código $codigo, salida: $salida"
  fi
done

for variable in CLAVE_PRIVADA_WEB URL_AGENTE USUARIO_TAILSCALE; do
  salida="$(unset "$variable"; ejecutar "$IMAGEN" -e TS_AUTHKEY="$CLAVE_TS_FALSA" 2>&1)"
  codigo=$?
  if [ "$codigo" -eq 64 ] && menciona "$salida" "$variable"; then
    aprobar "se niega a arrancar sin $variable"
  else
    suspender "sin $variable: código $codigo, salida: $salida"
  fi
done

rechaza_formato() {
  variable="$1"
  shift
  for malo in "$@"; do
    salida="$(env "$variable=$malo" docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY -e TS_HOSTNAME -e EMPAREJAMIENTO_LIBRE_HASTA -e CLAVE_ELEVENLABS_STT -e MINUTOS_STT_DIARIOS -e CLAVE_ELEVENLABS_TTS -e VOZ_ELEVENLABS -e CARACTERES_TTS_DIARIOS "$IMAGEN" 2>&1)"
    codigo=$?
    if [ "$codigo" -eq 64 ] && menciona "$salida" "$variable" && ! menciona "$salida" zqxw; then
      aprobar "rechaza $variable mal formada sin enseñar su valor ($(printf '%s' "$malo" | tr '\n\t' '  '))"
    else
      suspender "$variable=$malo: código $codigo, salida: $salida"
    fi
  done
}

export TS_AUTHKEY="$CLAVE_TS_FALSA"
rechaza_formato TS_AUTHKEY "tskey-api-zqxw" "zqxw" "tskey-auth-zqxw zqxw" "tskey-auth-zqxw'" "$(printf 'tskey-auth-zqxw\nzqxw')"
rechaza_formato TS_HOSTNAME "Zqxw" "-zqxw" "zqxw-" "zqxw zqxw" "zqxw_web" "zqxw.web" "zqxw$(printf 'a%.0s' $(seq 60))"
rechaza_formato CLAVE_PRIVADA_WEB "zqxw zqxw" "zqxw" "zqxw$(printf 'A%.0s' $(seq 59))+" "\"zqxw\"" "$(printf 'zqxw%.0s' $(seq 17))"
rechaza_formato URL_AGENTE "https://zqxw.railway.internal:8090" "http://zqxw.example.com:8090" "http://zqxw.railway.internal:8090/ruta" "http://zqxw.railway.internal" "http://zqxw.railway.internal:0809" "http://Zqxw.railway.internal:8090" "http://zqxw.railway.internal:8090 "
rechaza_formato USUARIO_TAILSCALE "zqxw zqxw" "zqxw@a.com,b@c.com" "zqxw" "@zqxw" "zqxw@" "zqxw@a@b"
rechaza_formato EMPAREJAMIENTO_LIBRE_HASTA "zqxw" "2026-12-06 12:00 zqxw"
rechaza_formato CLAVE_ELEVENLABS_STT "zqxw" "zqxw zqxw0123456789abcdefgh" "\"zqxw0123456789abcdefgh\"" "zqxw$(printf 'a%.0s' $(seq 200))" "$(printf 'zqxw0123456789abcdefgh\nzqxw')"
rechaza_formato MINUTOS_STT_DIARIOS "zqxw" "0" "121" "1.5" "007" "-3"
rechaza_formato CLAVE_ELEVENLABS_TTS "zqxw" "zqxw zqxw0123456789abcdefgh" "\"zqxw0123456789abcdefgh\"" "zqxw$(printf 'a%.0s' $(seq 200))" "$(printf 'zqxw0123456789abcdefgh\nzqxw')"
rechaza_formato VOZ_ELEVENLABS "zqxw" "zqxw0123456789ab-" "zqxw 0123456789abcd" "zqxw$(printf 'a%.0s' $(seq 40))" "zqxw0123456789ab/.."
rechaza_formato CARACTERES_TTS_DIARIOS "zqxw" "0" "99" "20001" "1.5" "0300" "-300" "100000"
salida="$(docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY -e CLAVE_ELEVENLABS_TTS="$CLAVE_TTS_FALSA" "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" VOZ_ELEVENLABS && ! menciona "$salida" "$CLAVE_TTS_FALSA"; then
  aprobar "CLAVE_ELEVENLABS_TTS sin VOZ_ELEVENLABS no arranca y no enseña la clave"
else
  suspender "CLAVE_ELEVENLABS_TTS sin VOZ_ELEVENLABS: código $codigo, salida: $salida"
fi
salida="$(docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY -e CLAVE_ELEVENLABS_STT="$CLAVE_TTS_FALSA" -e CLAVE_ELEVENLABS_TTS="$CLAVE_TTS_FALSA" -e VOZ_ELEVENLABS="$VOZ_FALSA" "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" CLAVE_ELEVENLABS_TTS && ! menciona "$salida" "$CLAVE_TTS_FALSA"; then
  aprobar "CLAVE_ELEVENLABS_TTS igual que CLAVE_ELEVENLABS_STT no arranca y no enseña la clave"
else
  suspender "CLAVE_ELEVENLABS_TTS igual que la de STT: código $codigo, salida: $salida"
fi
unset TS_AUTHKEY

salida="$(docker run --rm --entrypoint id "$IMAGEN" -u)"
if [ "$salida" = "0" ]; then
  aprobar "la imagen arranca como root para preparar el volumen (sin USER)"
else
  suspender "la imagen no arranca como root: $salida"
fi

version="$(docker run --rm --entrypoint tailscale "$IMAGEN" version 2>&1 | head -n 1)"
if [ "$version" = "1.104.7" ]; then
  aprobar "tailscale en la versión fijada (1.104.7)"
else
  suspender "versión de tailscale: $version"
fi

contenido="$(docker run --rm --entrypoint sh "$IMAGEN" -c '
for archivo in index.html sw.js manifest.webmanifest registerSW.js icono-192.png icono-512.png; do
  [ -f "/opt/web/publico/$archivo" ] && echo "publico $archivo"
done
[ -f /opt/web/dist/web/src/principal.js ] && echo servidor
[ -f /opt/web/dist/agente/src/firma.js ] && [ -f /opt/web/dist/agente/src/proyectos.js ] && echo compartido
[ -d /opt/web/node_modules/fastify ] && echo fastify
for paquete in typescript @types/node @types/ws vite vitest jsdom react; do
  [ -e "/opt/web/node_modules/$paquete" ] && echo "desarrollo $paquete"
done
find /opt/web -path /opt/web/node_modules -prune -o \( -name "*.ts" -o -name "*.test.js" -o -name tests -o -name "*.map" \) -print
find / -xdev -type f -perm /6000
command -v sudo npm npx corepack yarn
ls -d /opt/yarn-* /usr/local/lib/node_modules/npm /home/web 2>/dev/null
echo "uid $(id -u web)"
echo fin' 2>&1)"
esperado_publico=1
for archivo in index.html sw.js manifest.webmanifest registerSW.js icono-192.png icono-512.png; do
  contiene "$contenido" "publico $archivo" || esperado_publico=0
done
if [ "$esperado_publico" -eq 1 ]; then
  aprobar "la PWA construida está en /opt/web/publico"
else
  suspender "falta la PWA construida: $contenido"
fi
if contiene "$contenido" servidor && contiene "$contenido" compartido && contiene "$contenido" fastify; then
  aprobar "el servidor web compilado, la firma compartida y sus dependencias están en la imagen"
else
  suspender "falta el servidor web: $contenido"
fi
if ! contiene "$contenido" "uid 10001" || printf '%s\n' "$contenido" | grep -v -e '^publico ' -e '^servidor$' -e '^compartido$' -e '^fastify$' -e '^uid 10001$' -e '^fin$' | grep -q .; then
  suspender "la imagen lleva dependencias de desarrollo, fuentes, pruebas, setuid, sudo, npm o home, o web no tiene el uid 10001: $contenido"
else
  aprobar "sin dependencias de desarrollo, fuentes de pruebas, setuid, sudo, npm ni home; web con uid 10001"
fi

salida="$(timeout 90 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e RAILWAY_PUBLIC_DOMAIN= -e TS_FUNNEL= -e TS_AUTHKEY= "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" "TS_AUTHKEY" && ! menciona "$salida" "RAILWAY_PUBLIC_DOMAIN" && ! menciona "$salida" "TS_FUNNEL"; then
  aprobar "con el tailscaled real, sin estado ni clave, pide TS_AUTHKEY; las variables vacías no cuentan"
else
  suspender "tailscaled real sin estado ni clave: código $codigo, salida: $salida"
fi

docker volume create "$VOLUMEN" >/dev/null
docker run --rm -v "$VOLUMEN":/datos --entrypoint sh "$IMAGEN" -c 'mkdir -p /datos/web /datos/de-root && touch /datos/de-root/nota && chown -R root:root /datos && chmod 0777 /datos/web && ln -s /etc/passwd /datos/enlace' >/dev/null 2>&1
if ! docker run -d --name "$CONTENEDOR" -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY="$CLAVE_TS_FALSA" -e CLAVE_ELEVENLABS_STT="$CLAVE_STT_FALSA" -e MINUTOS_STT_DIARIOS=5 -e CLAVE_ELEVENLABS_TTS="$CLAVE_TTS_FALSA" -e VOZ_ELEVENLABS="$VOZ_FALSA" -e CARACTERES_TTS_DIARIOS=2000 -v "$VOLUMEN":/datos "$IMAGEN_FALSA" >/dev/null; then
  echo "FALLO el contenedor con tailscale simulado no arranca"
  exit 1
fi
if esperar_escucha "$CONTENEDOR"; then
  aprobar "con tailscale simulado y TS_AUTHKEY, la web arranca"
else
  suspender "la web no arranca con tailscale simulado: $(docker logs "$CONTENEDOR" 2>&1)"
fi

permisos="$(docker exec "$CONTENEDOR" stat -c '%U %a %n' /datos/web /datos/tailscale /run/web 2>&1)"
if contiene "$permisos" "web 700 /datos/web" && contiene "$permisos" "web 700 /datos/tailscale" && contiene "$permisos" "web 700 /run/web"; then
  aprobar "/datos/web, /datos/tailscale y /run/web son de web y 0700"
else
  suspender "permisos de las carpetas: $permisos"
fi

duenios="$(docker exec "$CONTENEDOR" sh -c 'stat -c %U /datos /datos/de-root/nota | sort -u; stat -L -c %U /etc/passwd' 2>&1)"
if [ "$duenios" = "$(printf 'web\nroot')" ]; then
  aprobar "el volumen de root pasa a web y un enlace no cambia el dueño de su destino"
else
  suspender "dueños tras el arranque: $duenios"
fi

pid_node="$(docker exec "$CONTENEDOR" sh -c 'for p in /proc/[0-9]*; do if [ "$(tr "\0" " " < "$p/cmdline" 2>/dev/null)" = "'"$NODE_WEB"' " ]; then basename "$p"; fi; done')"
if [ -n "$pid_node" ]; then
  aprobar "node corre con el servidor web (pid $pid_node)"
else
  suspender "no se encuentra el proceso node de la web"
fi

usuario_node="$(docker exec "$CONTENEDOR" stat -c %U "/proc/$pid_node" 2>&1)"
if [ "$usuario_node" = "web" ]; then
  aprobar "node corre como web"
else
  suspender "node corre como: $usuario_node"
fi

entorno_node="$(docker exec --user web "$CONTENEDOR" sh -c "tr '\0' '\n' < /proc/$pid_node/environ" 2>&1)"
if contiene "$entorno_node" "NODE_ENV=production" && ! printf '%s\n' "$entorno_node" | grep -q '^TS_' && ! menciona "$entorno_node" "$CLAVE_TS_FALSA"; then
  aprobar "TS_AUTHKEY no está en el entorno de node"
else
  suspender "el entorno de node lleva TS_*: $(printf '%s\n' "$entorno_node" | grep '^TS_' | cut -d= -f1)"
fi
if contiene "$entorno_node" "ORIGEN_WEB=https://web.colmena-prueba.ts.net" && ! printf '%s\n' "$entorno_node" | grep -q '^SOCKET_WEB='; then
  aprobar "ORIGEN_WEB sale del DNSName, en minúsculas y sin el punto final; sin SOCKET_WEB"
else
  suspender "ORIGEN_WEB o SOCKET_WEB inesperados: $(printf '%s\n' "$entorno_node" | grep -e '^ORIGEN_WEB=' -e '^SOCKET_WEB=')"
fi

pid_tailscaled="$(docker exec "$CONTENEDOR" sh -c 'for p in /proc/[0-9]*; do if tr "\0" " " < "$p/cmdline" 2>/dev/null | grep -q "^node -e .*createServer"; then basename "$p"; fi; done')"
entorno_tailscaled="$(docker exec --user web "$CONTENEDOR" sh -c "tr '\0' '\n' < /proc/$pid_tailscaled/environ" 2>&1)"
if contiene "$entorno_tailscaled" "NODE_ENV=production" && ! printf '%s\n' "$entorno_tailscaled" | grep -q -e '^CLAVE_PRIVADA_WEB=' -e '^TS_AUTHKEY=' -e '^CLAVE_ELEVENLABS_STT=' -e '^CLAVE_ELEVENLABS_TTS=' && ! menciona "$entorno_tailscaled" "$CLAVE_STT_FALSA" && ! menciona "$entorno_tailscaled" "$CLAVE_TTS_FALSA"; then
  aprobar "tailscaled arranca sin CLAVE_PRIVADA_WEB, TS_AUTHKEY, CLAVE_ELEVENLABS_STT ni CLAVE_ELEVENLABS_TTS en su entorno"
else
  suspender "entorno de tailscaled ($pid_tailscaled): $(printf '%s\n' "$entorno_tailscaled" | cut -d= -f1 | tr '\n' ' ')"
fi
if printf '%s\n' "$entorno_tailscaled" | grep -qx 'TS_DEBUG_MTU=1200'; then
  aprobar "tailscaled usa un MTU de 1200, para clientes cuyo camino no pasa paquetes de 1280"
else
  suspender "tailscaled sin TS_DEBUG_MTU=1200"
fi

usuario_pid1="$(docker exec "$CONTENEDOR" stat -c %U /proc/1 2>&1)"
de_root="$(docker exec --user web "$CONTENEDOR" sh -c 'for p in /proc/[0-9]*; do if awk "/^Uid:/ { exit !(\$2 == 0 || \$3 == 0) }" "$p/status" 2>/dev/null; then tr "\0" " " < "$p/cmdline"; echo; fi; done')"
if [ "$usuario_pid1" = "web" ] && [ -z "$de_root" ]; then
  aprobar "el proceso 1 es de web y ningún proceso corre como root"
else
  suspender "proceso 1 de $usuario_pid1; procesos de root: $de_root"
fi

escucha="$(docker exec "$CONTENEDOR" sh -c 'cat /proc/net/tcp /proc/net/tcp6 2>/dev/null' | awk '$4 == "0A" { print $2 }' | sort -u | tr '\n' ' ')"
if [ "$escucha" = "0100007F:1F90 " ]; then
  aprobar "escucha solo en 127.0.0.1:8080 por TCP, nada en 0.0.0.0 ni en ::"
else
  suspender "puertos TCP escuchando: $escucha"
fi

socket_node="$(docker exec --user web "$CONTENEDOR" sh -c "ls -l /proc/$pid_node/fd 2>/dev/null | sed -n 's/.*socket:\[\([0-9]*\)\]/\1/p'" 2>&1 | sort -u)"
inodo_8080="$(docker exec "$CONTENEDOR" sh -c 'cat /proc/net/tcp' | awk '$2 == "0100007F:1F90" && $4 == "0A" { print $10 }')"
if [ -n "$inodo_8080" ] && printf '%s\n' "$socket_node" | grep -qxF "$inodo_8080"; then
  aprobar "quien escucha en 127.0.0.1:8080 es el node de la web"
else
  suspender "127.0.0.1:8080 (inodo '$inodo_8080') no es del node de la web: $socket_node"
fi

respuesta="$(docker exec --user web "$CONTENEDOR" node -e '
require("node:http").get({ host: "127.0.0.1", port: 8080, path: "/" }, (r) => {
  console.log(r.statusCode + " " + r.headers["content-type"] + " | " + r.headers["content-security-policy"]);
  r.resume();
}).on("error", (e) => console.log("error " + e.code));
' 2>&1)"
if menciona "$respuesta" "200 text/html" && menciona "$respuesta" "default-src 'self'"; then
  aprobar "en 127.0.0.1:8080 sirve la PWA con su CSP"
else
  suspender "la PWA en 127.0.0.1:8080: $respuesta"
fi

llamadas="$(docker exec "$CONTENEDOR" cat /tmp/tailscale-falso.log 2>&1)"
if menciona "$llamadas" "tailscaled --tun=userspace-networking" && menciona "$llamadas" "--statedir=/datos/tailscale" && menciona "$llamadas" "--socket=/run/web/tailscaled.sock" && menciona "$llamadas" "--no-logs-no-support"; then
  aprobar "tailscaled arranca en userspace, con el estado en el volumen y sin enviar registros"
else
  suspender "argumentos de tailscaled: $llamadas"
fi
if menciona "$llamadas" "up --auth-key=file:/run/web/clave-tailscale --hostname=web --advertise-tags=tag:giskard-web" && contiene "$llamadas" "clave-leida"; then
  aprobar "sin estado, entra en la tailnet con la clave desde un archivo, etiqueta tag:giskard-web y nombre neutro"
else
  suspender "llamada a tailscale up: $llamadas"
fi
orden="$(printf '%s\n' "$llamadas" | sed -n 's/^tailscale --socket=[^ ]* \(serve .*\)$/\1/p' | tr '\n' '|')"
if [ "$orden" = "serve reset|serve --bg --https=443 http://127.0.0.1:8080|serve status --json|" ]; then
  aprobar "serve reset, serve --bg --https=443 a http://127.0.0.1:8080 y comprobación del estado, en ese orden"
else
  suspender "llamadas a serve: $orden"
fi
if menciona "$llamadas" "funnel"; then
  suspender "el arranque llama a funnel: $llamadas"
else
  aprobar "el arranque no llama a funnel"
fi

restos="$(docker exec "$CONTENEDOR" sh -c "ls /run/web; grep -rlF '$CLAVE_TS_FALSA' /datos /run /tmp /home 2>/dev/null; echo fin" 2>&1)"
if ! contiene "$restos" "clave-tailscale" && [ "$(printf '%s\n' "$restos" | grep -cv -e '^fin$' -e '^tailscaled.sock$')" -eq 0 ]; then
  aprobar "el archivo de la clave se borra y la clave no queda escrita en ningún sitio"
else
  suspender "restos de la clave: $restos"
fi

lineas_de_orden="$(docker exec --user web "$CONTENEDOR" sh -c 'for p in /proc/[0-9]*; do tr "\0" " " < "$p/cmdline" 2>/dev/null; echo; done' 2>&1)"
if menciona "$lineas_de_orden" "node /opt/web" && ! menciona "$lineas_de_orden" "$CLAVE_TS_FALSA" && ! menciona "$lineas_de_orden" "$CLAVE_PRIVADA_WEB" && ! menciona "$lineas_de_orden" "$CLAVE_STT_FALSA" && ! menciona "$lineas_de_orden" "$CLAVE_TTS_FALSA"; then
  aprobar "ninguna línea de órdenes lleva TS_AUTHKEY, la clave privada, CLAVE_ELEVENLABS_STT ni CLAVE_ELEVENLABS_TTS"
else
  suspender "líneas de órdenes con claves: $lineas_de_orden"
fi

if docker logs "$CONTENEDOR" 2>&1 | grep -qF -e "$CLAVE_TS_FALSA" -e "$CLAVE_PRIVADA_WEB" -e "$CLAVE_STT_FALSA" -e "$CLAVE_TTS_FALSA"; then
  suspender "los registros enseñan TS_AUTHKEY, la clave privada, CLAVE_ELEVENLABS_STT o CLAVE_ELEVENLABS_TTS"
else
  aprobar "los registros no enseñan TS_AUTHKEY, la clave privada, CLAVE_ELEVENLABS_STT ni CLAVE_ELEVENLABS_TTS"
fi

if contiene "$entorno_node" "CLAVE_ELEVENLABS_STT=$CLAVE_STT_FALSA" && docker logs "$CONTENEDOR" 2>&1 | grep -qx "voz: transcripción activa"; then
  aprobar "node recibe CLAVE_ELEVENLABS_STT y activa la transcripción"
else
  suspender "node sin CLAVE_ELEVENLABS_STT o sin «voz: transcripción activa»: $(docker logs "$CONTENEDOR" 2>&1 | grep '^voz:')"
fi

if contiene "$entorno_node" "CLAVE_ELEVENLABS_TTS=$CLAVE_TTS_FALSA" && contiene "$entorno_node" "VOZ_ELEVENLABS=$VOZ_FALSA" && docker logs "$CONTENEDOR" 2>&1 | grep -qx "voz: síntesis activa"; then
  aprobar "node recibe CLAVE_ELEVENLABS_TTS y VOZ_ELEVENLABS y activa la síntesis"
else
  suspender "node sin CLAVE_ELEVENLABS_TTS o sin «voz: síntesis activa»: $(docker logs "$CONTENEDOR" 2>&1 | grep '^voz:')"
fi

inicio="$(date +%s)"
docker stop -t 10 "$CONTENEDOR" >/dev/null 2>&1
duracion=$(( $(date +%s) - inicio ))
if [ "$duracion" -lt 5 ]; then
  aprobar "se para limpio con docker stop (${duracion} s)"
else
  suspender "docker stop tarda ${duracion} s: las señales no llegan"
fi
docker rm -f "$CONTENEDOR" >/dev/null 2>&1

docker run -d --name "$CONTENEDOR" -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -v "$VOLUMEN":/datos "$IMAGEN_FALSA" >/dev/null
if esperar_escucha "$CONTENEDOR" && ! docker exec "$CONTENEDOR" grep -q " up " /tmp/tailscale-falso.log; then
  aprobar "con estado en el volumen arranca sin TS_AUTHKEY y sin volver a iniciar sesión"
else
  suspender "con estado y sin clave: $(docker logs "$CONTENEDOR" 2>&1)"
fi
docker rm -f "$CONTENEDOR" >/dev/null 2>&1

docker run -d --name "$CONTENEDOR" -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY="$CLAVE_TS_FALSA" -v "$VOLUMEN":/datos "$IMAGEN_FALSA" >/dev/null
if esperar_escucha "$CONTENEDOR" && ! docker exec "$CONTENEDOR" grep -q " up " /tmp/tailscale-falso.log && docker logs "$CONTENEDOR" 2>&1 | grep -q "aviso: .*TS_AUTHKEY" && ! docker exec "$CONTENEDOR" test -e /run/web/clave-tailscale; then
  aprobar "con estado y TS_AUTHKEY avisa, no usa la clave y borra su archivo"
else
  suspender "con estado y clave: $(docker logs "$CONTENEDOR" 2>&1)"
fi
docker exec --user web "$CONTENEDOR" sh -c 'for p in /proc/[0-9]*; do if tr "\0" " " < "$p/cmdline" 2>/dev/null | grep -q "^node -e .*createServer"; then kill -9 "$(basename "$p")"; fi; done' >/dev/null 2>&1
parado=""
for _ in $(seq 40); do
  if [ "$(docker inspect -f '{{.State.Running}}' "$CONTENEDOR" 2>/dev/null)" != "true" ]; then
    parado=1
    break
  fi
  sleep 0.5
done
if [ -n "$parado" ] && docker logs "$CONTENEDOR" 2>&1 | grep -q "error: tailscaled"; then
  aprobar "si tailscaled muere, el contenedor se para y lo dice"
else
  suspender "tras matar tailscaled: parado='$parado', $(docker logs "$CONTENEDOR" 2>&1 | tail -n 3)"
fi
docker rm -f "$CONTENEDOR" >/dev/null 2>&1

salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e FALSO_FUNNEL=1 -v "$VOLUMEN":/datos "$IMAGEN_FALSA" 2>&1)"
codigo=$?
if [ "$codigo" -ne 0 ] && menciona "$salida" "Funnel" && ! menciona "$salida" "web: escuchando"; then
  aprobar "se niega a seguir si serve status trae Funnel"
else
  suspender "con Funnel: código $codigo, salida: $salida"
fi

for serve in \
  '{"TCP":{"443":{"TCPForward":"127.0.0.1:22"}}}' \
  '{"TCP":{"443":{"HTTPS":true,"TerminateTLS":"x"}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:22"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"unix:/run/web/web.sock"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080/"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://localhost:8080"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://0.0.0.0:8080"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080","AcceptAppCaps":["x"]}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"otro.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true},"8080":{"TCPForward":"127.0.0.1:8080"}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"},"/x":{"Path":"/etc"}}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}},"Foreground":{"s":{"AllowFunnel":{"a.ts.net:443":true}}}}' \
  '{"TCP":{"443":{"HTTPS":true}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}},"Services":{"svc:x":{}}}' \
  '{"TCP":{"443":{"HTTPS":true},"8443":{"HTTPS":true}},"Web":{"a.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8080"}}}}}' \
  'no es json'; do
  salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e FALSO_SERVE="$serve" -v "$VOLUMEN":/datos "$IMAGEN_FALSA" 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "tailscale serve" && ! menciona "$salida" "web: escuchando"; then
    aprobar "se niega a seguir con serve status inesperado ($serve)"
  else
    suspender "con serve status $serve: código $codigo, salida: $salida"
  fi
done

for dns in "zqxw zqxw." "" "zqxw" "zqxw.ts.net/ruta." ".zqxw.ts.net."; do
  salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e FALSO_DNS="$dns" -v "$VOLUMEN":/datos "$IMAGEN_FALSA" 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "DNSName" && ! menciona "$salida" "web: escuchando"; then
    aprobar "se niega a seguir con un DNSName que no sirve para ORIGEN_WEB ('$dns')"
  else
    suspender "con DNSName '$dns': código $codigo, salida: $salida"
  fi
done

docker volume create "$VOLUMEN-root" >/dev/null
salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -v "$VOLUMEN-root":/datos "$IMAGEN_FALSA" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" "TS_AUTHKEY"; then
  aprobar "sin estado ni TS_AUTHKEY se niega a seguir"
else
  suspender "sin estado ni clave: código $codigo, salida: $salida"
fi

docker volume create "$VOLUMEN-enlace" >/dev/null
docker run --rm -v "$VOLUMEN-enlace":/datos --entrypoint sh "$IMAGEN" -c 'mkdir -p /datos/otra && rmdir /datos/web && ln -s /datos/otra /datos/web' >/dev/null 2>&1
salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY="$CLAVE_TS_FALSA" -v "$VOLUMEN-enlace":/datos "$IMAGEN_FALSA" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" "/datos/web"; then
  aprobar "se niega a arrancar si /datos/web es un enlace"
else
  suspender "con /datos/web enlazada: código $codigo, salida: $salida"
fi

docker run --rm -v "$VOLUMEN-enlace":/datos --entrypoint sh "$IMAGEN" -c 'rm /datos/web && mkdir /datos/web && rmdir /datos/tailscale && ln -s /datos/otra /datos/tailscale' >/dev/null 2>&1
salida="$(timeout 60 docker run --rm -e CLAVE_PRIVADA_WEB -e URL_AGENTE -e USUARIO_TAILSCALE -e TS_AUTHKEY="$CLAVE_TS_FALSA" -v "$VOLUMEN-enlace":/datos "$IMAGEN_FALSA" 2>&1)"
codigo=$?
if [ "$codigo" -eq 64 ] && menciona "$salida" "/datos/tailscale"; then
  aprobar "se niega a arrancar si /datos/tailscale es un enlace"
else
  suspender "con /datos/tailscale enlazada: código $codigo, salida: $salida"
fi

if [ "$FALLOS" -ne 0 ]; then
  echo "$FALLOS pruebas fallidas"
  exit 1
fi
echo "todas las pruebas pasan"
