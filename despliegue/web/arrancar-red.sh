#!/bin/sh
set -eu

umask 077

estado=/datos/tailscale
control=/run/web/tailscaled.sock
clave=/run/web/clave-tailscale
nombre="${TS_HOSTNAME:-web}"
etiqueta=tag:giskard-web
SOCKET_WEB=/run/web/web.sock
export SOCKET_WEB
unset TS_HOSTNAME

trap 'rm -f "$clave"' EXIT

fallar() {
  echo "error: $2" >&2
  exit "$1"
}

campo() {
  node -e '
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (trozo) => { texto += trozo; });
process.stdin.on("end", () => {
  let valor;
  try { valor = process.argv.slice(1).reduce((objeto, clave) => objeto?.[clave], JSON.parse(texto)); } catch { valor = undefined; }
  process.stdout.write(typeof valor === "string" ? valor : "");
});' "$@"
}

revisar_serve() {
  node -e '
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (trozo) => { texto += trozo; });
process.stdin.on("end", () => {
  let configuracion;
  try { configuracion = JSON.parse(texto || "{}"); } catch { process.stdout.write("ilegible"); return; }
  const funnel = Object.values(configuracion.AllowFunnel ?? {}).some(Boolean);
  const puertos = Object.keys(configuracion.TCP ?? {});
  if (funnel) process.stdout.write("funnel");
  else if (puertos.length !== 1 || puertos[0] !== "443") process.stdout.write("puertos");
  else process.stdout.write("ok");
});'
}

estado_red() {
  tailscale --socket="$control" status --json 2>/dev/null | campo BackendState
}

esperar_estado() {
  intentos=0
  while :; do
    actual="$(estado_red)"
    for buscado in "$@"; do
      if [ "$actual" = "$buscado" ]; then
        return 0
      fi
    done
    intentos=$((intentos + 1))
    if [ "$intentos" -gt 120 ]; then
      fallar 1 "tailscaled no llega a ${*} (estado: ${actual:-ninguno})"
    fi
    sleep 0.5
  done
}

env -u CLAVE_PRIVADA_WEB -u USUARIO_TAILSCALE -u URL_AGENTE -u EMPAREJAMIENTO_LIBRE_HASTA \
  tailscaled --tun=userspace-networking --statedir="$estado" --state="$estado/tailscaled.state" --socket="$control" --no-logs-no-support &

esperar_estado NeedsLogin NeedsMachineAuth Stopped Starting Running

if [ "$actual" = "NeedsLogin" ]; then
  if [ ! -s "$clave" ]; then
    fallar 64 "el nodo no tiene sesión en la tailnet y falta TS_AUTHKEY; crea una clave de un solo uso con $etiqueta, ponla y bórrala tras el primer arranque"
  fi
  if ! tailscale --socket="$control" up --auth-key="file:$clave" --hostname="$nombre" --advertise-tags="$etiqueta"; then
    fallar 1 "no se pudo entrar en la tailnet; revisa que TS_AUTHKEY no esté usada ni caducada y que pueda poner $etiqueta"
  fi
elif [ -e "$clave" ]; then
  echo "aviso: TS_AUTHKEY está puesta pero el nodo ya tiene sesión en la tailnet; no la uso. Bórrala del servicio" >&2
fi
rm -f "$clave"

esperar_estado Running

dns="$(tailscale --socket="$control" status --json | campo Self DNSName)"
dns="$(printf '%s' "${dns%.}" | tr '[:upper:]' '[:lower:]')"
case "$dns" in
  ''|*[!a-z0-9.-]*|.*|*.|*..*|*.-*|*-.*|-*|*-)
    fallar 1 "el DNSName del nodo no sirve para derivar ORIGEN_WEB"
    ;;
  *.*) ;;
  *)
    fallar 1 "el DNSName del nodo no sirve para derivar ORIGEN_WEB"
    ;;
esac
ORIGEN_WEB="https://$dns"
export ORIGEN_WEB

tailscale --socket="$control" serve reset
tailscale --socket="$control" serve --bg --https=443 "unix:$SOCKET_WEB"
revision="$(tailscale --socket="$control" serve status --json | revisar_serve)"
if [ "$revision" != "ok" ]; then
  tailscale --socket="$control" serve reset || true
  if [ "$revision" = "funnel" ]; then
    fallar 1 "tailscale serve tiene Funnel activo; el servicio web nunca se publica fuera de la tailnet. Quita funnel de la política de la etiqueta"
  fi
  fallar 1 "tailscale serve tiene una configuración inesperada ($revision); solo debe servir HTTPS en el 443"
fi

trap - EXIT
exec node /opt/web/dist/web/src/principal.js
