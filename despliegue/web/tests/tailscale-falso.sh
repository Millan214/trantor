#!/bin/sh
set -eu

registro=/tmp/tailscale-falso.log
marca=/datos/tailscale/tailscaled.state
programa="$(basename "$0")"
printf '%s %s\n' "$programa" "$*" >> "$registro"

if [ "$programa" = tailscaled ]; then
  socket=""
  for argumento in "$@"; do
    case "$argumento" in
      --socket=*) socket="${argumento#--socket=}" ;;
    esac
  done
  exec node -e 'require("node:net").createServer((conexion) => conexion.end()).listen(process.argv[1])' "$socket"
fi

case "${1:-}" in
  --socket=*) shift ;;
esac

case "$*" in
  "status --json")
    if [ -e "$marca" ]; then estado=Running; else estado=NeedsLogin; fi
    printf '{"BackendState":"%s","Self":{"DNSName":"%s"}}\n' "$estado" "${FALSO_DNS-Web.Colmena-Prueba.ts.net.}"
    ;;
  up\ *)
    archivo=""
    for argumento in "$@"; do
      case "$argumento" in
        --auth-key=file:*) archivo="${argumento#--auth-key=file:}" ;;
      esac
    done
    case "$(cat "$archivo")" in
      tskey-auth-?*) echo clave-leida >> "$registro" ;;
      *) exit 1 ;;
    esac
    : > "$marca"
    ;;
  "serve status --json")
    if [ -n "${FALSO_SERVE:-}" ]; then
      printf '%s\n' "$FALSO_SERVE"
    elif [ -n "${FALSO_FUNNEL:-}" ]; then
      printf '{"TCP":{"443":{"HTTPS":true}},"AllowFunnel":{"web.colmena-prueba.ts.net:443":true}}\n'
    else
      printf '{"TCP":{"443":{"HTTPS":true}},"Web":{"web.colmena-prueba.ts.net:443":{"Handlers":{"/":{"Proxy":"unix:/run/web/web.sock"}}}}}\n'
    fi
    ;;
  serve\ *) ;;
  *) exit 2 ;;
esac
