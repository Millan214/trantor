#!/bin/sh
set -u

export MSYS_NO_PATHCONV=1

DIRECTORIO_AGENTE="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"
IMAGEN="trantor-agente:prueba"
VOLUMEN="trantor-agente-prueba-$$"
VERSION_CLAUDE="$(sed -n 's/^ARG CLAUDE_CODE_VERSION=//p' "$DIRECTORIO_AGENTE/Dockerfile" 2>/dev/null)"
TOKEN_FALSO="token-falso-que-no-debe-salir"
CLAVE_FALSA="clave-falsa-que-no-debe-salir"
TOKEN_GITHUB_FALSO="github_pat_falso_que_no_debe_salir"
ORIGEN_PRUEBA="file:///prueba"
FALLOS=0

aprobar() { echo "ok    $1"; }
suspender() { echo "FALLO $1"; FALLOS=$((FALLOS + 1)); }

limpiar() {
  docker rm -f "$VOLUMEN-contenedor" >/dev/null 2>&1
  docker volume rm "$VOLUMEN" "$VOLUMEN-origen" "$VOLUMEN-repos" "$VOLUMEN-vacio" "$VOLUMEN-sin-token" >/dev/null 2>&1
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

contiene() { printf '%s\n' "$1" | grep -qxF -- "$2"; }
menciona() { printf '%s\n' "$1" | grep -qF -- "$2"; }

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
cat /proc/1/environ >/dev/null 2>&1 && echo environ-legible || echo environ-ilegible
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
if contiene "$salida" 0 && contiene "$salida" environ-ilegible; then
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

if [ "$FALLOS" -ne 0 ]; then
  echo "$FALLOS pruebas fallidas"
  exit 1
fi
echo "todas las pruebas pasan"
