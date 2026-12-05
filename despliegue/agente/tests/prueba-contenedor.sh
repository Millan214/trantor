#!/bin/sh
set -u

export MSYS_NO_PATHCONV=1

DIRECTORIO_AGENTE="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
IMAGEN="trantor-agente:prueba"
VOLUMEN="trantor-agente-prueba-$$"
VERSION_CLAUDE="$(sed -n 's/^ARG CLAUDE_CODE_VERSION=//p' "$DIRECTORIO_AGENTE/Dockerfile" 2>/dev/null)"
TOKEN_FALSO="token-falso-que-no-debe-salir"
CLAVE_FALSA="clave-falsa-que-no-debe-salir"
FALLOS=0

aprobar() { echo "ok    $1"; }
suspender() { echo "FALLO $1"; FALLOS=$((FALLOS + 1)); }

limpiar() {
  docker rm -f "$VOLUMEN-contenedor" >/dev/null 2>&1
  docker volume rm "$VOLUMEN" >/dev/null 2>&1
}
trap limpiar EXIT

if ! docker build -q -t "$IMAGEN" "$DIRECTORIO_AGENTE" >/dev/null; then
  echo "FALLO la imagen no se construye"
  exit 1
fi

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e ANTHROPIC_API_KEY="$CLAVE_FALSA" "$IMAGEN" true 2>&1)"
codigo=$?
if [ "$codigo" -ne 0 ] && echo "$salida" | grep -q CLAUDE_CODE_OAUTH_TOKEN && echo "$salida" | grep -q ANTHROPIC_API_KEY; then
  aprobar "se niega a arrancar con el token y la clave a la vez"
else
  suspender "con el token y la clave a la vez: código $codigo, salida: $salida"
fi
if echo "$salida" | grep -q -e "$TOKEN_FALSO" -e "$CLAVE_FALSA"; then
  suspender "el mensaje de error enseña el valor de una credencial"
else
  aprobar "el mensaje de error no enseña credenciales"
fi

if docker run --rm "$IMAGEN" true >/dev/null 2>&1; then
  suspender "arranca sin credenciales"
else
  aprobar "se niega a arrancar sin credenciales"
fi

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN= -e ANTHROPIC_API_KEY= "$IMAGEN" true >/dev/null 2>&1; then
  suspender "arranca con las variables vacías"
else
  aprobar "una variable vacía cuenta como no puesta"
fi

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e ANTHROPIC_API_KEY= "$IMAGEN" sh -c '[ -z "${ANTHROPIC_API_KEY+x}" ]' >/dev/null 2>&1; then
  aprobar "una clave de API vacía no llega al proceso"
else
  suspender "una clave de API vacía llega al proceso"
fi

for credencial in CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY; do
  for malo in "zqxw zqxw" '"zqxw"' "$(printf 'zqxw\tzqxw')" "$(printf 'zqxw\nzqxw')"; do
    salida="$(docker run --rm -e "$credencial=$malo" "$IMAGEN" true 2>&1)"
    codigo=$?
    if [ "$codigo" -ne 0 ] && echo "$salida" | grep -q "$credencial" && ! echo "$salida" | grep -q zqxw; then
      aprobar "se niega a arrancar con $credencial mal pegada y no enseña su valor"
    else
      suspender "$credencial mal pegada: código $codigo, salida: $salida"
    fi
  done
done

for variable in ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e "$variable=valor-falso" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && echo "$salida" | grep -q "$variable"; then
    aprobar "se niega a arrancar con $variable"
  else
    suspender "arranca con $variable: código $codigo"
  fi
done

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e ANTHROPIC_BASE_URL= "$IMAGEN" true >/dev/null 2>&1; then
  aprobar "una variable de destino vacía no impide arrancar"
else
  suspender "una variable de destino vacía impide arrancar"
fi

uid="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" id -u 2>&1)"
if [ -n "$uid" ] && [ "$uid" != "0" ]; then
  aprobar "el proceso no corre como root (uid $uid)"
else
  suspender "el proceso corre como root o no arranca: $uid"
fi

docker volume create "$VOLUMEN" >/dev/null
docker run --rm -v "$VOLUMEN":/datos --entrypoint sh "$IMAGEN" -c 'mkdir -p /datos/de-root && touch /datos/de-root/nota && chown -R root:root /datos' >/dev/null 2>&1
for intento in 1 2; do
  duenio="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -v "$VOLUMEN":/datos "$IMAGEN" sh -c 'touch /datos/escrito /datos/de-root/nota && stat -c %U /datos /datos/claude /datos/de-root/nota | sort -u' 2>&1)"
  if [ "$duenio" = "agente" ]; then
    aprobar "el volumen de root queda escribible por agente (arranque $intento)"
  else
    suspender "el volumen no queda a nombre de agente en el arranque $intento: $duenio"
  fi
done

docker run --rm -v "$VOLUMEN":/datos --entrypoint sh "$IMAGEN" -c 'ln -sf /etc/passwd /datos/enlace && chown -h root:root /datos/enlace' >/dev/null 2>&1
duenio="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -v "$VOLUMEN":/datos "$IMAGEN" stat -c %U /etc/passwd 2>&1)"
if [ "$duenio" = "root" ]; then
  aprobar "un enlace del volumen hacia fuera no cambia el dueño de su destino"
else
  suspender "un enlace del volumen cambió el dueño de /etc/passwd a: $duenio"
fi

version="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" claude --version 2>&1)"
if [ -n "$VERSION_CLAUDE" ] && echo "$version" | grep -q "$VERSION_CLAUDE"; then
  aprobar "Claude Code en la versión fijada ($VERSION_CLAUDE)"
else
  suspender "versión de Claude Code: '$version', esperada '$VERSION_CLAUDE'"
fi

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" git --version >/dev/null 2>&1; then
  aprobar "git está instalado"
else
  suspender "falta git"
fi

entorno="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" sh -c 'echo "$DISABLE_AUTOUPDATER $CLAUDE_CONFIG_DIR $CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"' 2>&1)"
if [ "$entorno" = "1 /datos/claude 1" ]; then
  aprobar "variables de Claude Code en la imagen"
else
  suspender "variables de Claude Code: $entorno"
fi

docker run -d --name "$VOLUMEN-contenedor" -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" >/dev/null 2>&1
sleep 2
usuario_sleep="$(docker exec "$VOLUMEN-contenedor" sh -c 'for p in /proc/[0-9]*; do if tr "\0" " " < "$p/cmdline" 2>/dev/null | grep -q "^sleep infinity"; then stat -c %U "$p"; fi; done' 2>&1)"
if [ "$usuario_sleep" = "agente" ]; then
  aprobar "el proceso que queda encendido corre como agente"
else
  suspender "el proceso que queda encendido corre como: $usuario_sleep"
fi
inicio="$(date +%s)"
docker stop -t 10 "$VOLUMEN-contenedor" >/dev/null 2>&1
duracion=$(( $(date +%s) - inicio ))
if [ "$duracion" -lt 5 ]; then
  aprobar "se para limpio con docker stop (${duracion} s)"
else
  suspender "docker stop tarda ${duracion} s: las señales no llegan al proceso"
fi

if [ "$FALLOS" -ne 0 ]; then
  echo "$FALLOS pruebas fallidas"
  exit 1
fi
echo "todas las pruebas pasan"
