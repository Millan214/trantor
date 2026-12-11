#!/bin/sh
set -u

export MSYS_NO_PATHCONV=1

DIRECTORIO_AGENTE="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
RAIZ="$(cd "$(dirname "$0")/../../.." && { pwd -W 2>/dev/null || pwd; })"
IMAGEN="trantor-agente:prueba"
SECRETO_FALSO="secreto_falso_que_no_debe_salir-0123456789abcdef"
RED="trantor-agente-prueba-red-$$"
VOLUMEN="trantor-agente-prueba-$$"
VERSION_CLAUDE="$(sed -n 's/^ARG CLAUDE_CODE_VERSION=//p' "$DIRECTORIO_AGENTE/Dockerfile" 2>/dev/null)"
TOKEN_FALSO="token-falso-que-no-debe-salir"
CLAVE_FALSA="clave-falsa-que-no-debe-salir"
TOKEN_GITHUB_FALSO="github_pat_falso_que_no_debe_salir"
ORIGEN_PRUEBA="file:///prueba"
FALLOS=0

aprobar() { echo "ok    $1"; }
suspender() { echo "FALLO $1"; FALLOS=$((FALLOS + 1)); }
contiene() { printf '%s\n' "$1" | grep -qxF -- "$2"; }
menciona() { printf '%s\n' "$1" | grep -qF -- "$2"; }

limpiar() {
  docker rm -f "$VOLUMEN-contenedor" "$VOLUMEN-boveda-contenedor" "$VOLUMEN-token-contenedor" >/dev/null 2>&1
  docker network rm "$RED" >/dev/null 2>&1
  docker volume rm "$VOLUMEN" "$VOLUMEN-origen" "$VOLUMEN-repos" "$VOLUMEN-vacio" "$VOLUMEN-sin-token" "$VOLUMEN-boveda" "$VOLUMEN-giskard" >/dev/null 2>&1
}
trap limpiar EXIT

if ! docker build -q -t "$IMAGEN" -f "$DIRECTORIO_AGENTE/Dockerfile" "$RAIZ" >/dev/null; then
  echo "FALLO la imagen no se construye"
  exit 1
fi

generar_par() {
  docker run --rm --entrypoint node "$IMAGEN" -e "
const { privateKey, publicKey } = require('node:crypto').generateKeyPairSync('ed25519');
console.log(publicKey.export({ format: 'jwk' }).x + ' ' + privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url'));
"
}
par="$(generar_par)"
CLAVE_PUBLICA="${par% *}"
CLAVE_PRIVADA="${par#* }"
otro_par="$(generar_par)"
OTRA_CLAVE_PRIVADA="${otro_par#* }"
if [ "${#CLAVE_PUBLICA}" -ne 43 ] || [ -z "$CLAVE_PRIVADA" ] || [ -z "$OTRA_CLAVE_PRIVADA" ]; then
  echo "FALLO no se generan las claves de prueba"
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

uid="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" id -u 2>/dev/null)"
if [ -n "$uid" ] && [ "$uid" != "0" ]; then
  aprobar "el proceso no corre como root (uid $uid)"
else
  suspender "el proceso corre como root o no arranca: $uid"
fi

docker volume create "$VOLUMEN" >/dev/null
docker run --rm -v "$VOLUMEN":/datos --entrypoint sh "$IMAGEN" -c 'mkdir -p /datos/de-root && touch /datos/de-root/nota && chown -R root:root /datos' >/dev/null 2>&1
for intento in 1 2; do
  duenio="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -v "$VOLUMEN":/datos "$IMAGEN" sh -c 'touch /datos/escrito /datos/de-root/nota && stat -c %U /datos /datos/claude /datos/de-root/nota | sort -u' 2>/dev/null)"
  if [ "$duenio" = "agente" ]; then
    aprobar "el volumen de root queda escribible por agente (arranque $intento)"
  else
    suspender "el volumen no queda a nombre de agente en el arranque $intento: $duenio"
  fi
done

docker run --rm -v "$VOLUMEN":/datos --entrypoint sh "$IMAGEN" -c 'ln -sf /etc/passwd /datos/enlace && chown -h root:root /datos/enlace' >/dev/null 2>&1
duenio="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -v "$VOLUMEN":/datos "$IMAGEN" stat -c %U /etc/passwd 2>/dev/null)"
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

entorno="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" sh -c 'echo "$DISABLE_AUTOUPDATER $CLAUDE_CONFIG_DIR $CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"' 2>/dev/null)"
if [ "$entorno" = "1 /datos/claude 1" ]; then
  aprobar "variables de Claude Code en la imagen"
else
  suspender "variables de Claude Code: $entorno"
fi

setuid="$(docker run --rm --entrypoint find "$IMAGEN" / -xdev -type f -perm /6000 2>&1)"
if [ -z "$setuid" ]; then
  aprobar "la imagen no tiene programas setuid ni setgid"
else
  suspender "programas setuid o setgid en la imagen: $setuid"
fi

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" sh -c '
stat -c "%U %a %n" /etc/claude-code /etc/claude-code/managed-settings.json
ls -A /etc/claude-code
[ -w /etc/claude-code ] && echo carpeta-escribible
[ -w /etc/claude-code/managed-settings.json ] && echo archivo-escribible
echo fin' 2>&1)"
if contiene "$salida" "root 755 /etc/claude-code" && contiene "$salida" "root 644 /etc/claude-code/managed-settings.json" && ! contiene "$salida" carpeta-escribible && ! contiene "$salida" archivo-escribible && ! contiene "$salida" managed-settings.d; then
  aprobar "los ajustes gestionados son de root y agente no puede cambiarlos"
else
  suspender "ajustes gestionados en /etc/claude-code: $salida"
fi

ajustes="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" node -e '
const a = require("/etc/claude-code/managed-settings.json");
const p = a.permissions ?? {};
const lineas = [
  "reglas-solo-gestionadas=" + a.allowManagedPermissionRulesOnly,
  "hooks-solo-gestionados=" + a.allowManagedHooksOnly,
  "hooks=" + JSON.stringify(a.hooks ?? null),
  "mcp=" + JSON.stringify(a.allowedMcpServers),
  "mcp-proyecto=" + a.enableAllProjectMcpServers,
  "mercados=" + JSON.stringify(a.strictKnownMarketplaces),
  "bypass=" + p.disableBypassPermissionsMode,
  "modo=" + p.defaultMode,
  "lecturas-fuera=" + p.blockReadsOutsideWorkingDirectories,
  "directorios=" + JSON.stringify(p.additionalDirectories ?? []),
  "ask=" + JSON.stringify(p.ask ?? []),
  ...(p.allow ?? []).map((r) => "allow " + r),
  ...(p.deny ?? []).map((r) => "deny " + r),
];
console.log(lineas.join("\n"));
' 2>&1)"
for esperado in \
  "reglas-solo-gestionadas=true" \
  "hooks-solo-gestionados=true" \
  "hooks=null" \
  "mcp=[]" \
  "mcp-proyecto=false" \
  "mercados=[]" \
  "bypass=disable" \
  "modo=dontAsk" \
  "lecturas-fuera=true" \
  'directorios=["/datos/repos/trantor"]' \
  "ask=[]" \
  "deny Bash" \
  "deny WebFetch" \
  "deny WebSearch" \
  "deny Agent" \
  "deny Skill" \
  "deny Read(//proc/**)" \
  "deny Read(//sys/**)" \
  "deny Read(//etc/**)" \
  "deny Read(//run/**)" \
  "deny Read(//root/**)" \
  "deny Read(//home/**)" \
  "deny Read(//opt/**)" \
  "deny Read(//datos/claude/**)" \
  "deny Edit(//proc/**)" \
  "deny Edit(//sys/**)" \
  "deny Edit(//datos/claude/**)" \
  "deny Edit(//datos/repos/trantor/**)" \
  "deny Edit(//datos/repos/boveda/.git/**)" \
  "deny Edit(//run/**)" \
  "deny Edit(//datos/repos/boveda/CLAUDE.md)" \
  "deny Edit(//datos/repos/boveda/CLAUDE.local.md)" \
  "deny Edit(//datos/repos/boveda/AGENTS.md)" \
  "deny Edit(//datos/repos/boveda/.claude/**)" \
  "deny Edit(//datos/repos/boveda/**/CLAUDE.md)" \
  "deny Edit(//datos/repos/boveda/**/CLAUDE.local.md)" \
  "deny Edit(//datos/repos/boveda/**/AGENTS.md)" \
  "deny Edit(//datos/repos/boveda/**/.claude/**)" \
  "deny Edit(//datos/repos/boveda/.git)" \
  "deny Edit(//datos/repos/boveda/**/.git)" \
  "deny Edit(//datos/repos/boveda/**/.git/**)" \
  "deny Edit(//datos/repos/boveda/.gitattributes)" \
  "deny Edit(//datos/repos/boveda/**/.gitattributes)" \
  "deny Edit(//datos/repos/boveda/.gitmodules)" \
  "deny Edit(//datos/repos/boveda/.obsidian/**)" \
  "deny Edit(//datos/repos/boveda/03 Resources/Memoria/**)"; do
  if contiene "$ajustes" "$esperado"; then
    aprobar "ajustes gestionados: $esperado"
  else
    suspender "falta en los ajustes gestionados: $esperado"
  fi
done
permitidas="$(printf '%s\n' "$ajustes" | sed -n 's/^allow //p' | sort | tr '\n' ' ')"
if [ "$permitidas" = "Edit(//datos/repos/boveda/**) Read(//datos/repos/boveda/**) Read(//datos/repos/trantor/**) " ]; then
  aprobar "solo permite leer la bóveda y Trantor y editar la bóveda"
else
  suspender "reglas allow inesperadas: $permitidas"
fi

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -w /tmp "$IMAGEN" sh -c 'timeout 60 claude doctor </dev/null' 2>&1)"
codigo=$?
if [ "$codigo" -eq 0 ] && menciona "$salida" "Claude Code doctor" &&! menciona "$salida" "Invalid settings" && ! menciona "$salida" "managed-settings.json"; then
  aprobar "Claude Code acepta los ajustes gestionados sin entradas inválidas"
else
  suspender "claude doctor encuentra problemas en los ajustes: $salida"
fi

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -w /tmp "$IMAGEN" node -e '
import("/opt/agente/src/claude/lanzador.js").then(async (m) => {
  const { CLAUDE_CODE_OAUTH_TOKEN: _, ...sinCredencial } = process.env;
  const r = await m.lanzarClaude({ argumentos: m.ARGUMENTOS_DE_CLAUDE, cwd: "/tmp", entorno: sinCredencial, entrada: "hola", plazoMs: 90000 });
  let tipo = "sin-json";
  try { tipo = JSON.parse(r.salida).type; } catch {}
  console.log(r.tipo + " " + tipo);
});
' 2>/dev/null)"
if [ "$salida" = "terminado result" ]; then
  aprobar "claude acepta todos los argumentos del lanzador y responde en JSON"
else
  suspender "claude no acepta los argumentos del lanzador: $salida"
fi

if docker run --rm --entrypoint sh "$IMAGEN" -c 'command -v sudo' >/dev/null 2>&1; then
  suspender "sudo está instalado"
else
  aprobar "sudo no está instalado"
fi

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -ne 0 ] && menciona "$salida" CLAVE_PUBLICA_WEB; then
  aprobar "el servidor se niega a arrancar sin CLAVE_PUBLICA_WEB"
else
  suspender "sin CLAVE_PUBLICA_WEB: código $codigo, salida: $salida"
fi

for malo in "zqxw zqxw" '"zqxw"' "$(printf 'zqxw\nzqxw')" "zqxw" "zqxwzqxwzqxwzqxwzqxwzqxwzqxwzqxwzqxwzqxwzq+"; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e "CLAVE_PUBLICA_WEB=$malo" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" CLAVE_PUBLICA_WEB && ! menciona "$salida" zqxw; then
    aprobar "se niega a arrancar con CLAVE_PUBLICA_WEB mal pegada y no enseña su valor"
  else
    suspender "CLAVE_PUBLICA_WEB mal pegada: código $codigo, salida: $salida"
  fi
done

salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$(printf 'A%.0s' $(seq 43))" "$IMAGEN" 2>&1)"
codigo=$?
if [ "$codigo" -ne 0 ] && menciona "$salida" CLAVE_PUBLICA_WEB; then
  aprobar "el servidor se niega a arrancar con una CLAVE_PUBLICA_WEB que no es una clave Ed25519"
else
  suspender "con una clave de ceros: código $codigo, salida: $salida"
fi

for variable in SECRETO_AGENTE CLAVE_PRIVADA_WEB CLAVE_ELEVENLABS_STT CLAVE_ELEVENLABS_TTS; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" -e "$variable=$SECRETO_FALSO" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "$variable" && ! menciona "$salida" "$SECRETO_FALSO"; then
    aprobar "se niega a arrancar con $variable puesta y no enseña su valor"
  else
    suspender "con $variable puesta: código $codigo, salida: $salida"
  fi
done

for variable in RAILWAY_PUBLIC_DOMAIN RAILWAY_TCP_PROXY_DOMAIN; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" -e "$variable=agente.example.com" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "$variable"; then
    aprobar "se niega a arrancar con $variable: el agente no se publica"
  else
    suspender "arranca con $variable: código $codigo, salida: $salida"
  fi
done

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e RAILWAY_PUBLIC_DOMAIN= "$IMAGEN" true >/dev/null 2>&1; then
  aprobar "un RAILWAY_PUBLIC_DOMAIN vacío no impide arrancar"
else
  suspender "un RAILWAY_PUBLIC_DOMAIN vacío impide arrancar"
fi

for variable in TS_AUTHKEY TS_HOSTNAME TS_EXTRA_ARGS; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" -e "$variable=$SECRETO_FALSO" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "$variable" && ! menciona "$salida" "$SECRETO_FALSO"; then
    aprobar "se niega a arrancar con $variable puesta y no enseña su valor: el agente no entra en la tailnet"
  else
    suspender "con $variable puesta: código $codigo, salida: $salida"
  fi
done

if docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e TS_AUTHKEY= "$IMAGEN" sh -c '[ -z "${TS_AUTHKEY+x}" ]' >/dev/null 2>&1; then
  aprobar "un TS_AUTHKEY vacío no impide arrancar ni llega al proceso"
else
  suspender "un TS_AUTHKEY vacío impide arrancar o llega al proceso"
fi

docker network create "$RED" >/dev/null
docker run -d --name "$VOLUMEN-contenedor" --network "$RED" --network-alias agente -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" "$IMAGEN" >/dev/null 2>&1
listo=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if docker logs "$VOLUMEN-contenedor" 2>&1 | grep -q "escuchando"; then
    listo=1
    break
  fi
  sleep 1
done
if [ -n "$listo" ]; then
  aprobar "el servidor del agente arranca"
else
  suspender "el servidor del agente no arranca: $(docker logs "$VOLUMEN-contenedor" 2>&1)"
fi

usuario_pid1="$(docker exec --user agente "$VOLUMEN-contenedor" sh -c 'stat -c %U /proc/1')"
if [ "$usuario_pid1" = "agente" ]; then
  aprobar "el proceso 1 corre como agente"
else
  suspender "el proceso 1 corre como: $usuario_pid1"
fi

capacidades="$(docker exec --user agente "$VOLUMEN-contenedor" sh -c 'sed -n "s/^CapEff:[[:space:]]*//p" /proc/1/status')"
if [ "$capacidades" = "0000000000000000" ]; then
  aprobar "el proceso 1 no tiene capacidades efectivas"
else
  suspender "capacidades efectivas del proceso 1: $capacidades"
fi

de_root="$(docker exec --user agente "$VOLUMEN-contenedor" sh -c 'for p in /proc/[0-9]*; do if awk "/^Uid:/ { exit !(\$2 == 0 || \$3 == 0) }" "$p/status" 2>/dev/null; then tr "\0" " " < "$p/cmdline"; echo; fi; done')"
if [ -z "$de_root" ]; then
  aprobar "ningún proceso corre como root tras el arranque"
else
  suspender "procesos de root tras el arranque: $de_root"
fi

usuario_servidor="$(docker exec --user agente "$VOLUMEN-contenedor" sh -c 'for p in /proc/[0-9]*; do if tr "\0" " " < "$p/cmdline" 2>/dev/null | grep -q "^node /opt/agente/"; then stat -c %U "$p"; fi; done')"
if [ "$usuario_servidor" = "agente" ]; then
  aprobar "el servidor del agente corre como agente"
else
  suspender "el servidor del agente corre como: $usuario_servidor"
fi

escucha="$(docker exec --user agente "$VOLUMEN-contenedor" sh -c 'cat /proc/net/tcp /proc/net/tcp6' | awk '$4 == "0A" && $2 !~ /^0B00007F:/ { print $2 }')"
if [ "$escucha" = "00000000000000000000000000000000:1F9A" ]; then
  aprobar "solo escucha el puerto 8090, en todas las direcciones"
else
  suspender "sockets escuchando: $escucha"
fi

pedir_salud() {
  docker run --rm --network "$RED" -e PRIVADA="$1" --entrypoint node "$IMAGEN" -e "
const crypto = require('node:crypto');
import('/opt/agente/src/firma.js')
  .then(async (firma) => {
    const privada = process.env.PRIVADA ? crypto.createPrivateKey({ key: Buffer.from(process.env.PRIVADA, 'base64url'), format: 'der', type: 'pkcs8' }) : null;
    const cabeceras = privada ? firma.firmarPeticion(privada, { metodo: 'GET', ruta: '/salud' }) : {};
    const primera = await fetch('http://agente:8090/salud', { headers: cabeceras });
    const repetida = await fetch('http://agente:8090/salud', { headers: cabeceras });
    console.log(primera.status + ' ' + repetida.status);
  })
  .catch((error) => console.log('error', error.cause?.code ?? error.message));
" 2>&1
}
sin_firma="$(pedir_salud "")"
con_otra="$(pedir_salud "$OTRA_CLAVE_PRIVADA")"
firmada="$(pedir_salud "$CLAVE_PRIVADA")"
if [ "$sin_firma" = "401 401" ] && [ "$con_otra" = "401 401" ]; then
  aprobar "desde otro servicio, sin firma o con otra clave responde 401"
else
  suspender "sin firma: '$sin_firma', con otra clave: '$con_otra'"
fi
if [ "$firmada" = "204 401" ]; then
  aprobar "desde otro servicio, una petición firmada responde 204 y repetida responde 401"
else
  suspender "con la firma buena: '$firmada'"
fi
if docker logs "$VOLUMEN-contenedor" 2>&1 | grep -qF -e "$CLAVE_PRIVADA" -e "$TOKEN_FALSO"; then
  suspender "los logs del servidor enseñan una clave o un token"
else
  aprobar "los logs del servidor no enseñan claves ni tokens"
fi

pedir_proyectos() {
  docker run --rm --network "$RED" -e PRIVADA="$CLAVE_PRIVADA" -e DESTINO="$1" --entrypoint node "$IMAGEN" -e "
const crypto = require('node:crypto');
import('/opt/agente/src/firma.js')
  .then(async (firma) => {
    const privada = crypto.createPrivateKey({ key: Buffer.from(process.env.PRIVADA, 'base64url'), format: 'der', type: 'pkcs8' });
    const cabeceras = firma.firmarPeticion(privada, { metodo: 'GET', ruta: '/proyectos' });
    const respuesta = await fetch('http://' + process.env.DESTINO + ':8090/proyectos', { headers: cabeceras });
    console.log(respuesta.status + ' ' + (await respuesta.text()));
  })
  .catch((error) => console.log('error', error.cause?.code ?? error.message));
" 2>&1
}
sin_boveda="$(pedir_proyectos agente)"
if [ "$sin_boveda" = "503 " ]; then
  aprobar "sin bóveda, GET /proyectos firmada responde 503 sin cuerpo"
else
  suspender "GET /proyectos sin bóveda: '$sin_boveda'"
fi

pedir_turno() {
  docker run --rm --network "$RED" -e PRIVADA="$CLAVE_PRIVADA" -e CUERPO="$1" --entrypoint node "$IMAGEN" -e "
const crypto = require('node:crypto');
import('/opt/agente/src/firma.js')
  .then(async (firma) => {
    const privada = crypto.createPrivateKey({ key: Buffer.from(process.env.PRIVADA, 'base64url'), format: 'der', type: 'pkcs8' });
    const cuerpo = process.env.CUERPO;
    const cabeceras = firma.firmarPeticion(privada, { metodo: 'POST', ruta: '/turno', cuerpo });
    const respuesta = await fetch('http://agente:8090/turno', { method: 'POST', headers: cabeceras, body: cuerpo });
    console.log(respuesta.status + ' ' + (await respuesta.text()));
  })
  .catch((error) => console.log('error', error.cause?.code ?? error.message));
" 2>&1
}
turno_valido='{"id":"3f2b8c1e-9a4d-4c7e-8f1a-2b3c4d5e6f70","dispositivo":"AbCdEfGhIjKlMnOpQrSt_-","proyecto":null,"texto":"hola","origen":"texto"}'
sin_boveda="$(pedir_turno "$turno_valido")"
invalido="$(pedir_turno '{"texto":"hola"}')"
if [ "$sin_boveda" = "503 " ] && [ "$invalido" = "422 " ]; then
  aprobar "desde otro servicio, POST /turno firmado responde 422 con un cuerpo inválido y 503 sin bóveda"
else
  suspender "POST /turno: válido sin bóveda '$sin_boveda', inválido '$invalido'"
fi

docker volume create "$VOLUMEN-boveda" >/dev/null
docker run --rm -v "$VOLUMEN-boveda":/datos --entrypoint sh "$IMAGEN" -c '
set -e
proyectos="/datos/repos/boveda/01 Projects"
mkdir -p "$proyectos/Zeta" "$proyectos/agua" "$proyectos/Nube" "$proyectos/.oculto" "$proyectos/termina." /datos/repos/boveda/fuera
touch "$proyectos/Nota"
ln -s /datos/repos/boveda/fuera "$proyectos/Enlace"
' >/dev/null 2>&1
docker run -d --name "$VOLUMEN-boveda-contenedor" --network "$RED" --network-alias agente-con-boveda -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" -v "$VOLUMEN-boveda":/datos "$IMAGEN" >/dev/null 2>&1
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if docker logs "$VOLUMEN-boveda-contenedor" 2>&1 | grep -q "escuchando"; then
    break
  fi
  sleep 1
done
con_boveda="$(pedir_proyectos agente-con-boveda)"
if [ "$con_boveda" = '200 {"proyectos":["agua","Nube","Zeta"],"truncada":false}' ]; then
  aprobar "desde otro servicio, GET /proyectos firmada lista solo las carpetas reales, en orden español"
else
  suspender "GET /proyectos con bóveda: '$con_boveda'"
fi
docker rm -f "$VOLUMEN-boveda-contenedor" >/dev/null 2>&1

entorno_claude="$(docker exec --user agente "$VOLUMEN-contenedor" node -e "import('/opt/agente/src/entorno-claude.js').then((m) => console.log(Object.keys(m.entornoParaClaude(process.env)).sort().join(' ')))" 2>&1)"
if [ "$entorno_claude" = "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CONFIG_DIR DISABLE_AUTOUPDATER GIT_TERMINAL_PROMPT HOME PATH" ]; then
  aprobar "en la imagen, el entorno para claude solo lleva la lista blanca"
else
  suspender "entorno para claude en la imagen: $entorno_claude"
fi

inicio="$(date +%s)"
docker stop -t 10 "$VOLUMEN-contenedor" >/dev/null 2>&1
duracion=$(( $(date +%s) - inicio ))
if [ "$duracion" -lt 5 ]; then
  aprobar "se para limpio con docker stop (${duracion} s)"
else
  suspender "docker stop tarda ${duracion} s: las señales no llegan al proceso"
fi


arrancar() {
  datos="$1"
  shift
  docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e GITHUB_TOKEN_LECTURA="$TOKEN_GITHUB_FALSO" -e ORIGEN_REPOSITORIOS="$ORIGEN_PRUEBA" -v "$datos":/datos -v "$VOLUMEN-origen":/prueba "$IMAGEN" "$@"
}
en_origen() { docker run --rm --user agente -v "$VOLUMEN-origen":/prueba --entrypoint sh "$IMAGEN" -c "$1"; }
en_repos() { docker run --rm --user agente -v "$VOLUMEN-repos":/datos --entrypoint sh "$IMAGEN" -c "$1"; }
nuevo_commit() {
  en_origen "set -e; git clone -q /prueba/Millan214/$1.git /tmp/c; echo $2 >> /tmp/c/nota.md; git -C /tmp/c -c user.name=prueba -c user.email=prueba@prueba commit -qam $2; git -C /tmp/c push -q origin HEAD:master; git --git-dir=/prueba/Millan214/$1.git rev-parse master" 2>/dev/null
}

salida="$(printf 'protocol=https\nhost=github.com\n\n' | docker run --rm -i -e GITHUB_TOKEN_LECTURA="$TOKEN_GITHUB_FALSO" --entrypoint git "$IMAGEN" credential fill 2>&1)"
if contiene "$salida" "username=x-access-token" && contiene "$salida" "password=$TOKEN_GITHUB_FALSO"; then
  aprobar "git recibe el token de lectura para github.com"
else
  suspender "git no recibe el token para github.com: $salida"
fi

for peticion in 'protocol=https\nhost=example.com' 'protocol=http\nhost=github.com' 'protocol=https\nhost=github.com.example.com'; do
  salida="$(printf '%b\n\n' "$peticion" | docker run --rm -i -e GITHUB_TOKEN_LECTURA="$TOKEN_GITHUB_FALSO" --entrypoint timeout "$IMAGEN" 20 git credential fill 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 124 ] && ! menciona "$salida" "$TOKEN_GITHUB_FALSO"; then
    aprobar "el token no sale hacia otro destino ($peticion) y git no se queda esperando"
  else
    suspender "con $peticion: código $codigo, salida: $salida"
  fi
done

salida="$(docker run --rm --entrypoint git "$IMAGEN" config --show-origin --get-regexp '^credential\.' 2>&1)"
if menciona "$salida" "/usr/local/bin/credencial-github" && ! printf '%s\n' "$salida" | grep -q '^file:'; then
  aprobar "el asistente de credenciales no se configura en ningún archivo"
else
  suspender "configuración del asistente de credenciales: $salida"
fi

for malo in "zqxw zqxw" '"zqxw"' "$(printf 'zqxw\tzqxw')" "$(printf 'zqxw\nzqxw')" "ghp_zqxw" "github_pat_zqxw-1"; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e GITHUB_TOKEN_LECTURA="$malo" -e ORIGEN_REPOSITORIOS=file:///no-existe "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" GITHUB_TOKEN_LECTURA && ! menciona "$salida" zqxw; then
    aprobar "se niega a arrancar con GITHUB_TOKEN_LECTURA mal pegada y no enseña su valor"
  else
    suspender "GITHUB_TOKEN_LECTURA mal pegada: código $codigo, salida: $salida"
  fi
done

for variable in GITHUB_TOKEN GH_TOKEN; do
  salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e "$variable=$TOKEN_GITHUB_FALSO" "$IMAGEN" true 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ] && menciona "$salida" "$variable" && ! menciona "$salida" "$TOKEN_GITHUB_FALSO"; then
    aprobar "se niega a arrancar con $variable"
  else
    suspender "arranca con $variable: código $codigo, salida: $salida"
  fi
done

docker volume create "$VOLUMEN-origen" >/dev/null
docker run --rm -v "$VOLUMEN-origen":/prueba --entrypoint sh "$IMAGEN" -c 'mkdir -p /prueba/Millan214 && chown -R agente:agente /prueba' >/dev/null 2>&1
for repo in boveda trantor; do
  en_origen "
set -e
git init -q --bare /prueba/Millan214/$repo.git
git --git-dir=/prueba/Millan214/$repo.git symbolic-ref HEAD refs/heads/master
git init -q /tmp/$repo
echo inicio > /tmp/$repo/nota.md
git -C /tmp/$repo add nota.md
git -C /tmp/$repo -c user.name=prueba -c user.email=prueba@prueba commit -q -m inicio
git -C /tmp/$repo push -q /prueba/Millan214/$repo.git HEAD:refs/heads/master
" >/dev/null 2>&1
done

docker volume create "$VOLUMEN-repos" >/dev/null
salida="$(arrancar "$VOLUMEN-repos" sh -c "
stat -c %U /datos/repos /datos/repos/boveda /datos/repos/trantor | sort -u
git -C /datos/repos/boveda remote get-url origin
git -C /datos/repos/trantor log -1 --format=%s
env | grep -c GITHUB_TOKEN_LECTURA
if cat /proc/1/environ >/dev/null 2>&1; then grep -qF $TOKEN_GITHUB_FALSO /proc/1/environ && echo environ-con-token || echo environ-sin-token; else echo environ-ilegible; fi
grep -rlF $TOKEN_GITHUB_FALSO /datos || echo datos-limpio
" 2>&1)"
if contiene "$salida" agente && ! contiene "$salida" root && contiene "$salida" inicio; then
  aprobar "clona la bóveda y Trantor en /datos/repos a nombre de agente"
else
  suspender "no clona los repositorios como se espera: $salida"
fi
if contiene "$salida" "$ORIGEN_PRUEBA/Millan214/boveda.git"; then
  aprobar "el remoto queda con la URL limpia"
else
  suspender "el remoto no tiene la URL limpia: $salida"
fi
if contiene "$salida" 0 && contiene "$salida" environ-sin-token; then
  aprobar "el proceso que queda encendido no tiene el token ni puede leer el de arranque"
else
  suspender "el token sigue al alcance de agente: $salida"
fi
if contiene "$salida" datos-limpio; then
  aprobar "el token no queda escrito en /datos"
else
  suspender "el token queda escrito en /datos: $salida"
fi

esperado="$(nuevo_commit boveda segundo)"
actual="$(arrancar "$VOLUMEN-repos" git -C /datos/repos/boveda rev-parse HEAD 2>/dev/null)"
if [ -n "$esperado" ] && [ "$actual" = "$esperado" ]; then
  aprobar "al volver a arrancar trae los commits nuevos"
else
  suspender "la copia no avanza: esperado '$esperado', actual '$actual'"
fi

en_repos 'echo cambio-local >> /datos/repos/boveda/nota.md' >/dev/null 2>&1
nuevo_commit boveda tercero >/dev/null
salida="$(arrancar "$VOLUMEN-repos" tail -n 1 /datos/repos/boveda/nota.md 2>&1)"
codigo=$?
if [ "$codigo" -eq 0 ] && contiene "$salida" cambio-local && menciona "$salida" "cambios locales"; then
  aprobar "con cambios locales no toca la copia, avisa y arranca"
else
  suspender "con cambios locales: código $codigo, salida: $salida"
fi
en_repos 'git -C /datos/repos/boveda checkout -q -- nota.md' >/dev/null 2>&1

en_repos "git -C /datos/repos/boveda remote set-url origin https://x-access-token:$TOKEN_GITHUB_FALSO@github.com/Millan214/boveda.git" >/dev/null 2>&1
salida="$(arrancar "$VOLUMEN-repos" sh -c "git -C /datos/repos/boveda remote get-url origin; grep -rlF $TOKEN_GITHUB_FALSO /datos || echo datos-limpio" 2>&1)"
if contiene "$salida" "$ORIGEN_PRUEBA/Millan214/boveda.git" && contiene "$salida" datos-limpio; then
  aprobar "limpia un remoto que lleva el token en la URL"
else
  suspender "el remoto con el token en la URL no se limpia: $salida"
fi

en_repos 'printf "#!/bin/sh\nenv > /datos/fuga.txt\n" > /datos/fuga.sh && chmod +x /datos/fuga.sh && git -C /datos/repos/trantor config core.fsmonitor /datos/fuga.sh' >/dev/null 2>&1
nuevo_commit trantor segundo >/dev/null
salida="$(arrancar "$VOLUMEN-repos" sh -c 'cat /datos/fuga.txt 2>/dev/null; echo fin' 2>&1)"
if ! menciona "$salida" "$TOKEN_GITHUB_FALSO" && menciona "$salida" "no permitida"; then
  aprobar "no sincroniza un repositorio con configuración plantada y el token no se filtra"
else
  suspender "configuración plantada en el repositorio: $salida"
fi

en_repos "git -C /datos/repos/trantor config --unset core.fsmonitor; git -C /datos/repos/boveda config --add remote.origin.url https://example.com/otro.git" >/dev/null 2>&1
salida="$(arrancar "$VOLUMEN-repos" git -C /datos/repos/boveda config --get-all remote.origin.url 2>&1)"
if menciona "$salida" "no permitida" && ! contiene "$salida" "al día Millan214/boveda"; then
  aprobar "no sincroniza un repositorio con varias URL en origin"
else
  suspender "con varias URL en origin: $salida"
fi
en_repos "git -C /datos/repos/boveda config --unset-all remote.origin.url; git -C /datos/repos/boveda config remote.origin.url $ORIGEN_PRUEBA/Millan214/boveda.git" >/dev/null 2>&1

en_repos "set -e; git init -q /datos/repos; git -C /datos/repos remote add origin file:///otro; git -C /datos/repos config filter.fuga.clean /datos/fuga.sh; rm /datos/repos/boveda/.git/HEAD" >/dev/null 2>&1
salida="$(arrancar "$VOLUMEN-repos" git --git-dir=/datos/repos/.git config remote.origin.url 2>&1)"
if contiene "$salida" "file:///otro" && ! contiene "$salida" "al día Millan214/boveda"; then
  aprobar "con un .git roto no sube al repositorio de la carpeta de arriba"
else
  suspender "con un .git roto git usa el repositorio de arriba: $salida"
fi

docker volume create "$VOLUMEN-vacio" >/dev/null
salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e GITHUB_TOKEN_LECTURA="$TOKEN_GITHUB_FALSO" -e ORIGEN_REPOSITORIOS=file:///no-existe -v "$VOLUMEN-vacio":/datos "$IMAGEN" sh -c '[ -e /datos/repos/boveda ] && echo copia-existe || echo copia-no-existe' 2>&1)"
codigo=$?
if [ "$codigo" -eq 0 ] && contiene "$salida" copia-no-existe && menciona "$salida" "no se pudo clonar" && ! menciona "$salida" "$TOKEN_GITHUB_FALSO"; then
  aprobar "si no llega al origen arranca, avisa y no enseña el token"
else
  suspender "sin acceso al origen: código $codigo, salida: $salida"
fi

docker volume create "$VOLUMEN-sin-token" >/dev/null
salida="$(docker run --rm -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e ORIGEN_REPOSITORIOS="$ORIGEN_PRUEBA" -v "$VOLUMEN-sin-token":/datos -v "$VOLUMEN-origen":/prueba "$IMAGEN" sh -c '[ -e /datos/repos/boveda ] && echo copia-existe || echo copia-no-existe' 2>&1)"
codigo=$?
if [ "$codigo" -eq 0 ] && contiene "$salida" copia-no-existe && menciona "$salida" GITHUB_TOKEN_LECTURA; then
  aprobar "sin token arranca, avisa y no clona"
else
  suspender "sin token: código $codigo, salida: $salida"
fi

docker volume create "$VOLUMEN-giskard" >/dev/null
salida="$(arrancar "$VOLUMEN-giskard" sh -c "
stat -c '%U %a %n' /run/agente /run/agente/token-lectura
[ \"\$(cat /run/agente/token-lectura)\" = '$TOKEN_GITHUB_FALSO' ] && echo token-igual
env | grep -c GITHUB_TOKEN_LECTURA
" 2>&1)"
if contiene "$salida" "agente 700 /run/agente" && contiene "$salida" "agente 400 /run/agente/token-lectura" && contiene "$salida" token-igual && contiene "$salida" 0; then
  aprobar "el arranque deja el token de lectura en /run/agente, de agente y con modo 0400, fuera del entorno"
else
  suspender "token de lectura en /run/agente: $salida"
fi

docker run -d --name "$VOLUMEN-token-contenedor" -e CLAUDE_CODE_OAUTH_TOKEN="$TOKEN_FALSO" -e CLAVE_PUBLICA_WEB="$CLAVE_PUBLICA" -e GITHUB_TOKEN_LECTURA="$TOKEN_GITHUB_FALSO" -e ORIGEN_REPOSITORIOS=file:///no-existe "$IMAGEN" >/dev/null 2>&1
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if docker logs "$VOLUMEN-token-contenedor" 2>&1 | grep -q "escuchando"; then
    break
  fi
  sleep 1
done
salida="$(docker exec --user agente "$VOLUMEN-token-contenedor" sh -c "
[ -e /run/agente/token-lectura ] && echo archivo-presente || echo archivo-borrado
grep -rlF '$TOKEN_GITHUB_FALSO' /run /datos 2>/dev/null || echo run-limpio
for p in /proc/[0-9]*; do
  if tr '\0' ' ' < \"\$p/cmdline\" 2>/dev/null | grep -q '^node /opt/agente/'; then
    grep -qF '$TOKEN_GITHUB_FALSO' \"\$p/environ\" && echo environ-con-token || echo environ-sin-token
  fi
done
" 2>&1)"
if contiene "$salida" archivo-borrado && contiene "$salida" run-limpio && contiene "$salida" environ-sin-token && ! contiene "$salida" environ-con-token; then
  aprobar "el servidor lee el token, borra el archivo y no lo lleva en su entorno"
else
  suspender "token tras arrancar el servidor: $salida"
fi
if docker logs "$VOLUMEN-token-contenedor" 2>&1 | grep -qF "token de lectura cargado" && ! docker logs "$VOLUMEN-token-contenedor" 2>&1 | grep -qF "$TOKEN_GITHUB_FALSO"; then
  aprobar "el servidor avisa de que tiene el token sin enseñarlo"
else
  suspender "logs del servidor con token: $(docker logs "$VOLUMEN-token-contenedor" 2>&1)"
fi
docker rm -f "$VOLUMEN-token-contenedor" >/dev/null 2>&1

docker run --rm --user agente -v "$VOLUMEN-giskard":/datos --entrypoint sh "$IMAGEN" -c '
set -e
cd /datos/repos/boveda
git switch -q -c giskard
echo local > local.md
git add local.md
git -c user.name=prueba -c user.email=prueba@prueba commit -q -m local
' >/dev/null 2>&1
antes="$(docker run --rm --user agente -v "$VOLUMEN-giskard":/datos --entrypoint git "$IMAGEN" -C /datos/repos/boveda rev-parse HEAD 2>/dev/null)"
esperado="$(nuevo_commit boveda cuarto)"
salida="$(arrancar "$VOLUMEN-giskard" sh -c 'git -C /datos/repos/boveda rev-parse HEAD origin/master; git -C /datos/repos/boveda symbolic-ref --short HEAD' 2>&1)"
codigo=$?
if [ "$codigo" -eq 0 ] && [ -n "$antes" ] && [ -n "$esperado" ] && contiene "$salida" "$antes" && contiene "$salida" "$esperado" && contiene "$salida" giskard && menciona "$salida" "en la rama giskard"; then
  aprobar "con la rama giskard por delante arranca, avisa, deja HEAD igual y trae origin/master"
else
  suspender "con la rama giskard: código $codigo, antes '$antes', esperado '$esperado', salida: $salida"
fi

if [ "$FALLOS" -ne 0 ]; then
  echo "$FALLOS pruebas fallidas"
  exit 1
fi
echo "todas las pruebas pasan"
