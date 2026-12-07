#!/bin/sh
set -eu

umask 077

estado=/datos/tailscale
control=/run/web/tailscaled.sock
clave=/run/web/clave-tailscale
nombre="${TS_HOSTNAME:-web}"
etiqueta=tag:giskard-web
destino=http://127.0.0.1:8080
unset TS_HOSTNAME

trap 'rm -f "$clave"' EXIT
trap 'exit 143' TERM INT

fallar() {
  echo "error: $2" >&2
  exit "$1"
}

ts() {
  env -u CLAVE_PRIVADA_WEB -u CLAVE_ELEVENLABS_STT -u CLAVE_ELEVENLABS_TTS -u USUARIO_TAILSCALE -u URL_AGENTE -u EMPAREJAMIENTO_LIBRE_HASTA \
    timeout 60 tailscale --socket="$control" "$@"
}

leer_json() {
  env -u CLAVE_PRIVADA_WEB -u CLAVE_ELEVENLABS_STT -u CLAVE_ELEVENLABS_TTS node -e '
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (trozo) => { texto += trozo; });
process.stdin.on("end", () => {
  const [modo, ...argumentos] = process.argv.slice(1);
  let datos;
  try { datos = JSON.parse(texto); } catch { datos = undefined; }
  if (modo === "campo") {
    const valor = argumentos.reduce((objeto, clave) => objeto?.[clave], datos);
    process.stdout.write(typeof valor === "string" ? valor : "");
    return;
  }
  const [destino, anfitrion] = argumentos;
  const objeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const claves = (x) => (objeto(x) ? Object.keys(x) : []);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const conFunnel = (x) => Object.values(objeto(x?.AllowFunnel) ? x.AllowFunnel : {}).some(Boolean);
  if (!objeto(datos)) { process.stdout.write("ilegible"); return; }
  if (conFunnel(datos) || Object.values(objeto(datos.Foreground) ? datos.Foreground : {}).some(conFunnel)) { process.stdout.write("funnel"); return; }
  if (claves(datos).some((clave) => !["TCP", "Web", "AllowFunnel"].includes(clave))) { process.stdout.write("claves"); return; }
  if (!igual(datos.TCP, { 443: { HTTPS: true } })) { process.stdout.write("puertos"); return; }
  if (!igual(datos.Web, { [anfitrion + ":443"]: { Handlers: { "/": { Proxy: destino } } } })) { process.stdout.write("destino"); return; }
  process.stdout.write("ok");
});' "$@"
}

estado_red() {
  ts status --json 2>/dev/null | leer_json campo BackendState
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

env -u CLAVE_PRIVADA_WEB -u CLAVE_ELEVENLABS_STT -u CLAVE_ELEVENLABS_TTS -u USUARIO_TAILSCALE -u URL_AGENTE -u EMPAREJAMIENTO_LIBRE_HASTA TS_DEBUG_MTU=1200 \
  tailscaled --tun=userspace-networking --statedir="$estado" --state="$estado/tailscaled.state" --socket="$control" --no-logs-no-support &
red=$!

esperar_estado NeedsLogin NeedsMachineAuth Stopped Starting Running

if [ "$actual" = "NeedsLogin" ]; then
  if [ ! -s "$clave" ]; then
    fallar 64 "el nodo no tiene sesión en la tailnet y falta TS_AUTHKEY; crea una clave de un solo uso con $etiqueta, ponla y bórrala tras el primer arranque"
  fi
  if ! ts up --auth-key="file:$clave" --hostname="$nombre" --advertise-tags="$etiqueta"; then
    fallar 1 "no se pudo entrar en la tailnet; revisa que TS_AUTHKEY no esté usada ni caducada y que pueda poner $etiqueta"
  fi
elif [ -e "$clave" ]; then
  echo "aviso: TS_AUTHKEY está puesta pero el nodo ya tiene sesión en la tailnet; no la uso. Bórrala del servicio" >&2
fi
rm -f "$clave"

esperar_estado Running

dns="$(ts status --json | leer_json campo Self DNSName)"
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

ts serve reset || fallar 1 "tailscale serve reset no responde; revisa que HTTPS y Serve estén activos en la tailnet"
ts serve --bg --https=443 "$destino" || fallar 1 "tailscale serve no se pudo configurar; revisa que HTTPS y Serve estén activos en la tailnet"
revision="$(ts serve status --json | leer_json serve "$destino" "$dns")"
if [ "$revision" != "ok" ]; then
  ts serve reset || true
  if [ "$revision" = "funnel" ]; then
    fallar 1 "tailscale serve tiene Funnel activo; el servicio web nunca se publica fuera de la tailnet. Quita funnel de la política de la etiqueta"
  fi
  fallar 1 "tailscale serve tiene una configuración inesperada ($revision); solo debe servir HTTPS en el 443 hacia $destino"
fi

principal=$$
(
  trap - EXIT TERM INT
  while [ -r "/proc/$red/stat" ] && [ "$(sed 's/.*) //' "/proc/$red/stat" | cut -d ' ' -f 1)" != "Z" ]; do
    sleep 2
  done
  echo "error: tailscaled se ha parado; paro la web para que Railway la reinicie" >&2
  kill -HUP "$principal"
) &

trap - EXIT TERM INT
exec node /opt/web/dist/web/src/principal.js
