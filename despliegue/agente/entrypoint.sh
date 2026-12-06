#!/bin/sh
set -eu

[ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] || unset CLAUDE_CODE_OAUTH_TOKEN
[ -n "${ANTHROPIC_API_KEY:-}" ] || unset ANTHROPIC_API_KEY
[ -n "${GITHUB_TOKEN_LECTURA:-}" ] || unset GITHUB_TOKEN_LECTURA
[ -n "${SECRETO_AGENTE:-}" ] || unset SECRETO_AGENTE

for variable in RAILWAY_PUBLIC_DOMAIN RAILWAY_TCP_PROXY_DOMAIN; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable está puesta: el servicio del agente tiene un dominio público o un proxy TCP; quítalo en Settings → Networking" >&2
    exit 64
  fi
done

for variable in GITHUB_TOKEN GH_TOKEN; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable la leen otras herramientas por su cuenta y no está permitida; el acceso a GitHub va solo en GITHUB_TOKEN_LECTURA" >&2
    exit 64
  fi
  unset "$variable"
done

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

for credencial in CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY GITHUB_TOKEN_LECTURA SECRETO_AGENTE; do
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

if [ -n "${SECRETO_AGENTE:-}" ]; then
  case "$SECRETO_AGENTE" in
    *[!A-Za-z0-9_-]*)
      echo "error: SECRETO_AGENTE solo puede tener A-Z, a-z, 0-9, _ o -; genera otro en base64url o hexadecimal" >&2
      exit 64
      ;;
  esac
  if [ "${#SECRETO_AGENTE}" -lt 43 ]; then
    echo "error: SECRETO_AGENTE es demasiado corto; genera uno con al menos 32 bytes aleatorios" >&2
    exit 64
  fi
fi

sincronizar() {
  if [ -n "${GITHUB_TOKEN_LECTURA:-}" ]; then
    "$@" env -u CLAUDE_CODE_OAUTH_TOKEN -u ANTHROPIC_API_KEY -u SECRETO_AGENTE sincronizar-repositorios
  else
    echo "aviso: falta GITHUB_TOKEN_LECTURA; no se clonan ni se actualizan los repositorios" >&2
  fi
  unset GITHUB_TOKEN_LECTURA
}

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$CLAUDE_CONFIG_DIR"
  find /datos -xdev ! -user agente -exec chown -h agente:agente {} +
  sincronizar gosu agente
  exec gosu agente tini -- "$@"
fi

sincronizar env
exec tini -- "$@"
