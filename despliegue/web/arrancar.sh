#!/bin/sh
set -eu

PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH

fallar() {
  echo "error: $1" >&2
  exit 64
}

if [ "$(id -u)" != "0" ]; then
  fallar "arrancar prepara el volumen como root y luego baja a web; no fijes el usuario del contenedor"
fi

for variable in RAILWAY_PUBLIC_DOMAIN RAILWAY_TCP_PROXY_DOMAIN RAILWAY_TCP_PROXY_PORT RAILWAY_TCP_APPLICATION_PORT; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    fallar "$variable está puesta: el servicio web tiene un dominio público o un proxy TCP; quítalo en Settings → Networking"
  fi
  unset "$variable"
done

for variable in TS_FUNNEL TS_SERVE_CONFIG TS_DEST_IP TS_EXTRA_ARGS $(env | sed -n 's/^\(TS_[A-Za-z0-9_]*\)=.*/\1/p; s/^\(TAILSCALE_[A-Za-z0-9_]*\)=.*/\1/p'); do
  case "$variable" in
    TS_AUTHKEY|TS_HOSTNAME) continue ;;
  esac
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    fallar "$variable cambia cómo se comporta o se expone Tailscale y no está permitida; solo se admiten TS_AUTHKEY y TS_HOSTNAME. Bórrala del servicio"
  fi
  unset "$variable"
done

for variable in NODE_OPTIONS LD_PRELOAD LD_LIBRARY_PATH HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    fallar "$variable cambia cómo arrancan node o tailscaled o a dónde se conectan y no está permitida; bórrala del servicio"
  fi
  unset "$variable"
done

for variable in CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY GH_TOKEN SECRETO_AGENTE CLAVE_PUBLICA_WEB $(env | sed -n 's/^\(GITHUB_TOKEN[A-Za-z0-9_]*\)=.*/\1/p'); do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    fallar "$variable es de otro servicio y no puede estar en el servicio web; bórrala de sus variables"
  fi
  unset "$variable"
done

for variable in TS_AUTHKEY TS_HOSTNAME EMPAREJAMIENTO_LIBRE_HASTA CLAVE_ELEVENLABS_STT MINUTOS_STT_DIARIOS CLAVE_ELEVENLABS_TTS VOZ_ELEVENLABS CARACTERES_TTS_DIARIOS; do
  eval "valor=\${$variable:-}"
  [ -n "$valor" ] || unset "$variable"
done
unset valor

for variable in CLAVE_PRIVADA_WEB URL_AGENTE USUARIO_TAILSCALE; do
  eval "valor=\${$variable:-}"
  if [ -z "$valor" ]; then
    fallar "falta $variable; mira despliegue/.env.example"
  fi
done
unset valor

if [ -n "${TS_AUTHKEY:-}" ]; then
  case "$TS_AUTHKEY" in
    tskey-auth-*[!A-Za-z0-9-]*)
      fallar "TS_AUTHKEY tiene caracteres que no son de una clave de Tailscale; vuelve a copiarla"
      ;;
    tskey-auth-?*) ;;
    *)
      fallar "TS_AUTHKEY no es una clave de autenticación (empiezan por tskey-auth-)"
      ;;
  esac
fi

if [ -n "${TS_HOSTNAME:-}" ]; then
  case "$TS_HOSTNAME" in
    *[!a-z0-9-]*|-*|*-)
      fallar "TS_HOSTNAME solo admite minúsculas, números y guiones, sin guion al principio ni al final"
      ;;
  esac
  if [ "${#TS_HOSTNAME}" -gt 63 ]; then
    fallar "TS_HOSTNAME tiene más de 63 caracteres"
  fi
fi

case "$CLAVE_PRIVADA_WEB" in
  *[!A-Za-z0-9_-]*)
    fallar "CLAVE_PRIVADA_WEB solo puede tener A-Z, a-z, 0-9, _ o -; pásala con clave-en-linea por una tubería"
    ;;
esac
if [ "${#CLAVE_PRIVADA_WEB}" -ne 64 ]; then
  fallar "CLAVE_PRIVADA_WEB debe tener 64 caracteres (PKCS8 DER de Ed25519 en base64url)"
fi

url_mala() {
  fallar "URL_AGENTE debe ser http://<servicio>.railway.internal:<puerto>, sin ruta; en Railway, http://trantor.railway.internal:8090"
}
case "$URL_AGENTE" in
  http://*) ;;
  *) url_mala ;;
esac
resto="${URL_AGENTE#http://}"
anfitrion="${resto%:*}"
puerto="${resto##*:}"
[ "$anfitrion:$puerto" = "$resto" ] || url_mala
case "$puerto" in
  ''|0*|*[!0-9]*) url_mala ;;
esac
[ "${#puerto}" -le 5 ] || url_mala
case "$anfitrion" in
  127.0.0.1|localhost) ;;
  *.railway.internal)
    servicio="${anfitrion%.railway.internal}"
    case "$servicio" in
      ''|[!a-z]*|*[!a-z0-9-]*) url_mala ;;
    esac
    ;;
  *) url_mala ;;
esac
unset resto anfitrion puerto servicio

case "$USUARIO_TAILSCALE" in
  *[!A-Za-z0-9._%+@-]*|@*|*@|*@*@*)
    fallar "USUARIO_TAILSCALE debe ser un login de Tailscale, como nombre@dominio, sin espacios ni comas"
    ;;
  *@*) ;;
  *)
    fallar "USUARIO_TAILSCALE debe ser un login de Tailscale, como nombre@dominio, sin espacios ni comas"
    ;;
esac

if [ -n "${EMPAREJAMIENTO_LIBRE_HASTA:-}" ]; then
  case "$EMPAREJAMIENTO_LIBRE_HASTA" in
    *[!0-9TZ:.+-]*)
      fallar "EMPAREJAMIENTO_LIBRE_HASTA debe ser una fecha ISO con zona horaria, como 2026-12-06T12:30:00Z"
      ;;
  esac
fi

if [ -n "${CLAVE_ELEVENLABS_STT:-}" ]; then
  case "$CLAVE_ELEVENLABS_STT" in
    *[!A-Za-z0-9_-]*)
      fallar "CLAVE_ELEVENLABS_STT solo puede tener A-Z, a-z, 0-9, _ o -; vuelve a copiarla sin espacios ni comillas"
      ;;
  esac
  if [ "${#CLAVE_ELEVENLABS_STT}" -lt 20 ] || [ "${#CLAVE_ELEVENLABS_STT}" -gt 200 ]; then
    fallar "CLAVE_ELEVENLABS_STT debe tener de 20 a 200 caracteres; vuelve a copiarla"
  fi
fi

if [ -n "${MINUTOS_STT_DIARIOS:-}" ]; then
  case "$MINUTOS_STT_DIARIOS" in
    0*|*[!0-9]*)
      fallar "MINUTOS_STT_DIARIOS debe ser un número entero de 1 a 120"
      ;;
  esac
  if [ "${#MINUTOS_STT_DIARIOS}" -gt 3 ] || [ "$MINUTOS_STT_DIARIOS" -gt 120 ]; then
    fallar "MINUTOS_STT_DIARIOS debe ser un número entero de 1 a 120"
  fi
fi

if [ -n "${CLAVE_ELEVENLABS_TTS:-}" ]; then
  case "$CLAVE_ELEVENLABS_TTS" in
    *[!A-Za-z0-9_-]*)
      fallar "CLAVE_ELEVENLABS_TTS solo puede tener A-Z, a-z, 0-9, _ o -; vuelve a copiarla sin espacios ni comillas"
      ;;
  esac
  if [ "${#CLAVE_ELEVENLABS_TTS}" -lt 20 ] || [ "${#CLAVE_ELEVENLABS_TTS}" -gt 200 ]; then
    fallar "CLAVE_ELEVENLABS_TTS debe tener de 20 a 200 caracteres; vuelve a copiarla"
  fi
  if [ "$CLAVE_ELEVENLABS_TTS" = "${CLAVE_ELEVENLABS_STT:-}" ]; then
    fallar "CLAVE_ELEVENLABS_TTS no puede ser la misma que CLAVE_ELEVENLABS_STT; crea una clave solo con Text to Speech y User"
  fi
  if [ -z "${VOZ_ELEVENLABS:-}" ]; then
    fallar "falta VOZ_ELEVENLABS; es el identificador de la voz que usa CLAVE_ELEVENLABS_TTS"
  fi
fi

if [ -n "${VOZ_ELEVENLABS:-}" ]; then
  case "$VOZ_ELEVENLABS" in
    *[!A-Za-z0-9]*)
      fallar "VOZ_ELEVENLABS solo puede tener letras y números; vuelve a copiarla"
      ;;
  esac
  if [ "${#VOZ_ELEVENLABS}" -lt 16 ] || [ "${#VOZ_ELEVENLABS}" -gt 40 ]; then
    fallar "VOZ_ELEVENLABS debe tener de 16 a 40 letras o números"
  fi
fi

if [ -n "${CARACTERES_TTS_DIARIOS:-}" ]; then
  case "$CARACTERES_TTS_DIARIOS" in
    0*|*[!0-9]*)
      fallar "CARACTERES_TTS_DIARIOS debe ser un número entero de 100 a 20000"
      ;;
  esac
  if [ "${#CARACTERES_TTS_DIARIOS}" -gt 5 ] || [ "$CARACTERES_TTS_DIARIOS" -lt 100 ] || [ "$CARACTERES_TTS_DIARIOS" -gt 20000 ]; then
    fallar "CARACTERES_TTS_DIARIOS debe ser un número entero de 100 a 20000"
  fi
fi

for carpeta in /datos/web /datos/tailscale /run/web; do
  if [ -L "$carpeta" ]; then
    fallar "$carpeta es un enlace simbólico; bórralo del volumen"
  fi
done

umask 077
mkdir -p /datos/web /datos/tailscale /run/web
find /datos -xdev ! -user web -exec chown -h web:web {} +
chown -h web:web /run/web
chmod 0700 /datos/web /datos/tailscale /run/web

clave=/run/web/clave-tailscale
rm -f "$clave"
if [ -n "${TS_AUTHKEY:-}" ]; then
  printf '%s' "$TS_AUTHKEY" > "$clave"
  chown -h web:web "$clave"
  chmod 0600 "$clave"
fi
unset TS_AUTHKEY

exec gosu web tini -g -- /usr/local/bin/arrancar-red
