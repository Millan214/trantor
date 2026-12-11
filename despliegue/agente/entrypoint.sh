#!/bin/sh
set -eu

[ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] || unset CLAUDE_CODE_OAUTH_TOKEN
[ -n "${ANTHROPIC_API_KEY:-}" ] || unset ANTHROPIC_API_KEY
[ -n "${GITHUB_TOKEN_LECTURA:-}" ] || unset GITHUB_TOKEN_LECTURA
[ -n "${CLAVE_PUBLICA_WEB:-}" ] || unset CLAVE_PUBLICA_WEB

for variable in RAILWAY_PUBLIC_DOMAIN RAILWAY_TCP_PROXY_DOMAIN; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable está puesta: el servicio del agente tiene un dominio público o un proxy TCP; quítalo en Settings → Networking" >&2
    exit 64
  fi
done

for variable in $(env | sed -n 's/^\(TS_[A-Za-z0-9_]*\)=.*/\1/p'); do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable está puesta: el servicio del agente nunca entra en la tailnet; bórrala del servicio en Railway" >&2
    exit 64
  fi
  unset "$variable"
done

for variable in GITHUB_TOKEN GH_TOKEN; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable la leen otras herramientas por su cuenta y no está permitida; el acceso a GitHub va solo en GITHUB_TOKEN_LECTURA" >&2
    exit 64
  fi
  unset "$variable"
done

if [ -n "${SECRETO_AGENTE:-}" ]; then
  echo "error: SECRETO_AGENTE ya no se usa desde F1.13; bórrala del servicio en Railway" >&2
  exit 64
fi
if [ -n "${CLAVE_PRIVADA_WEB:-}" ]; then
  echo "error: CLAVE_PRIVADA_WEB no puede estar en el servicio del agente; vive solo en el servicio web" >&2
  exit 64
fi
if [ -n "${CLAVE_ELEVENLABS_STT:-}" ]; then
  echo "error: CLAVE_ELEVENLABS_STT no puede estar en el servicio del agente; vive solo en el servicio web" >&2
  exit 64
fi
if [ -n "${CLAVE_ELEVENLABS_TTS:-}" ]; then
  echo "error: CLAVE_ELEVENLABS_TTS no puede estar en el servicio del agente; vive solo en el servicio web" >&2
  exit 64
fi
unset SECRETO_AGENTE CLAVE_PRIVADA_WEB CLAVE_ELEVENLABS_STT CLAVE_ELEVENLABS_TTS

for variable in ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable cambia cómo o a dónde se autentica Claude Code y no está permitida; quítala" >&2
    exit 64
  fi
  unset "$variable"
done

if [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] && [ -n "${ANTHROPIC_API_KEY:-}" ]; then
  echo "error: CLAUDE_CODE_OAUTH_TOKEN y ANTHROPIC_API_KEY no pueden estar puestas a la vez; quita una de las dos" >&2
  exit 64
fi

if [ -z "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] && [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  echo "error: falta la credencial de Claude Code; pon CLAUDE_CODE_OAUTH_TOKEN o, como respaldo, ANTHROPIC_API_KEY" >&2
  exit 64
fi

for credencial in CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY GITHUB_TOKEN_LECTURA CLAVE_PUBLICA_WEB; do
  eval "valor=\${$credencial:-}"
  case "$valor" in
    *[[:space:]\"\']*)
      echo "error: $credencial tiene espacios, saltos de línea o comillas; vuelve a pegarla en una sola línea, sin comillas" >&2
      exit 64
      ;;
  esac
done
unset valor

if [ -n "${GITHUB_TOKEN_LECTURA:-}" ]; then
  case "$GITHUB_TOKEN_LECTURA" in
    github_pat_*[!A-Za-z0-9_]*)
      echo "error: GITHUB_TOKEN_LECTURA tiene caracteres que no son de un token de GitHub; vuelve a copiarlo" >&2
      exit 64
      ;;
    github_pat_?*) ;;
    *)
      echo "error: GITHUB_TOKEN_LECTURA no es un token de grano fino (empiezan por github_pat_); crea uno de solo lectura" >&2
      exit 64
      ;;
  esac
fi

if [ -n "${CLAVE_PUBLICA_WEB:-}" ]; then
  case "$CLAVE_PUBLICA_WEB" in
    *[!A-Za-z0-9_-]*)
      echo "error: CLAVE_PUBLICA_WEB solo puede tener A-Z, a-z, 0-9, _ o -; copia la clave pública que imprime generar-claves" >&2
      exit 64
      ;;
  esac
  if [ "${#CLAVE_PUBLICA_WEB}" -ne 43 ]; then
    echo "error: CLAVE_PUBLICA_WEB debe tener 43 caracteres; copia la clave pública que imprime generar-claves" >&2
    exit 64
  fi
fi

guardar_token() {
  [ -n "${GITHUB_TOKEN_LECTURA:-}" ] || return 0
  if rm -rf /run/agente \
    && mkdir -m 0700 /run/agente 2>/dev/null \
    && (umask 077 && printf '%s' "$GITHUB_TOKEN_LECTURA" > /run/agente/token-lectura) \
    && chmod 0400 /run/agente/token-lectura \
    && "$@"; then
    return 0
  fi
  echo "aviso: no se pudo dejar el token de lectura al servidor; los turnos no traerán lo de casa" >&2
}

sincronizar() {
  if [ -n "${GITHUB_TOKEN_LECTURA:-}" ]; then
    "$@" env -u CLAUDE_CODE_OAUTH_TOKEN -u ANTHROPIC_API_KEY -u CLAVE_PUBLICA_WEB sincronizar-repositorios
  else
    echo "aviso: falta GITHUB_TOKEN_LECTURA; no se clonan ni se actualizan los repositorios" >&2
  fi
  unset GITHUB_TOKEN_LECTURA
}

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$CLAUDE_CONFIG_DIR"
  find /datos -xdev ! -user agente -exec chown -h agente:agente {} +
  guardar_token chown -R agente:agente /run/agente
  sincronizar gosu agente
  exec gosu agente tini -- "$@"
fi

guardar_token true
sincronizar env
exec tini -- "$@"
