#!/bin/sh
set -eu

[ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] || unset CLAUDE_CODE_OAUTH_TOKEN
[ -n "${ANTHROPIC_API_KEY:-}" ] || unset ANTHROPIC_API_KEY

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

for credencial in CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY; do
  eval "valor=\${$credencial:-}"
  case "$valor" in
    *[[:space:]\"\']*)
      echo "error: $credencial tiene espacios, saltos de línea o comillas; vuelve a pegarla en una sola línea, sin comillas" >&2
      exit 64
      ;;
  esac
done
unset valor

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$CLAUDE_CONFIG_DIR"
  find /datos -xdev ! -user agente -exec chown -h agente:agente {} +
  exec gosu agente "$@"
fi

exec "$@"
