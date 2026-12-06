#!/bin/sh
set -eu

for variable in TS_FUNNEL TS_SERVE_CONFIG TS_DEST_IP TS_EXTRA_ARGS; do
  eval "valor=\${$variable:-}"
  if [ -n "$valor" ]; then
    echo "error: $variable no se usa en esta prueba y no está permitida; quítala" >&2
    exit 64
  fi
done

if [ -z "${TS_AUTHKEY:-}" ]; then
  echo "error: falta TS_AUTHKEY; crea una clave de autenticación efímera y de un solo uso en Tailscale" >&2
  exit 64
fi

case "$TS_AUTHKEY" in
  tskey-auth-*[!A-Za-z0-9-]*)
    echo "error: TS_AUTHKEY tiene caracteres que no son de una clave de Tailscale; vuelve a copiarla" >&2
    exit 64
    ;;
  tskey-auth-?*) ;;
  *)
    echo "error: TS_AUTHKEY no es una clave de autenticación (empiezan por tskey-auth-)" >&2
    exit 64
    ;;
esac

nombre="${TS_HOSTNAME:-giskard-prueba}"
case "$nombre" in
  *[!a-z0-9-]*|-*|*-)
    echo "error: TS_HOSTNAME solo admite minúsculas, números y guiones" >&2
    exit 64
    ;;
esac

umask 077
estado="$(mktemp -d)"
socket="$estado/tailscaled.sock"
printf '%s' "$TS_AUTHKEY" > "$estado/clave"
unset TS_AUTHKEY

tailscaled --tun=userspace-networking --state=mem: --statedir="$estado" --socket="$socket" &

intentos=0
until [ -S "$socket" ]; do
  intentos=$((intentos + 1))
  if [ "$intentos" -gt 60 ]; then
    rm -f "$estado/clave"
    echo "error: tailscaled no arranca" >&2
    exit 1
  fi
  sleep 0.5
done

if ! tailscale --socket="$socket" up --auth-key="file:$estado/clave" --hostname="$nombre"; then
  rm -f "$estado/clave"
  echo "error: no se pudo entrar en la tailnet; revisa la clave y que no esté usada o caducada" >&2
  exit 1
fi
rm -f "$estado/clave"

tailscale --socket="$socket" serve --bg http://127.0.0.1:8080
tailscale --socket="$socket" serve status

exec node /app/servidor.mjs
