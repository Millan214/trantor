#!/bin/sh
set -eu

[ "${1:-}" = "get" ] || exit 0

protocolo=""
servidor=""
while IFS= read -r linea; do
  [ -n "$linea" ] || break
  case "$linea" in
    protocol=*) protocolo="${linea#protocol=}" ;;
    host=*) servidor="${linea#host=}" ;;
  esac
done

[ "$protocolo" = "https" ] || exit 0
[ "$servidor" = "github.com" ] || exit 0
[ -n "${GITHUB_TOKEN_LECTURA:-}" ] || exit 0

printf 'username=x-access-token\npassword=%s\n' "$GITHUB_TOKEN_LECTURA"
