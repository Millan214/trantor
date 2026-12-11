#!/bin/sh
set -fu

DESTINO_REPOSITORIOS="${DESTINO_REPOSITORIOS:-/datos/repos}"
ORIGEN="${ORIGEN_REPOSITORIOS:-https://github.com}"
REFERENCIAS_ORIGEN="+refs/heads/*:refs/remotes/origin/*"

ocultar() {
  awk '
    BEGIN { token = ENVIRON["GITHUB_TOKEN_LECTURA"] }
    {
      if (token != "") {
        while ((posicion = index($0, token)) > 0) {
          $0 = substr($0, 1, posicion - 1) "[token oculto]" substr($0, posicion + length(token))
        }
      }
      print
    }
  '
}

avisar() {
  printf 'repositorios: %s\n' "$1" | ocultar >&2
}

git_aislado() {
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_CEILING_DIRECTORIES="$DESTINO_REPOSITORIOS" \
    timeout 120 git -c core.hooksPath=/dev/null -c core.fsmonitor=false "$@"
}

git_en_copia() {
  copia="$1"
  shift
  GIT_DIR="$copia/.git" GIT_WORK_TREE="$copia" git_aislado "$@"
}

estructura_permitida() {
  [ ! -L "$1" ] || return 1
  [ ! -L "$1/.git" ] || return 1
  [ -d "$1/.git" ] || return 1
  for sobrante in commondir gitdir config.worktree objects/info/alternates objects/info/http-alternates info/grafts; do
    [ ! -e "$1/.git/$sobrante" ] || return 1
  done
  [ -f "$1/.git/HEAD" ]
}

configuracion_permitida() {
  copia="$1"
  url="$2"
  claves="$(git_en_copia "$copia" config --list --show-scope --name-only 2>/dev/null)" || return 1
  while IFS= read -r linea; do
    ambito="${linea%%	*}"
    clave="${linea#*	}"
    case "$ambito" in
      local|worktree) ;;
      *) continue ;;
    esac
    case "$clave" in
      core.repositoryformatversion|core.filemode|core.bare|core.logallrefupdates) ;;
      remote.origin.url|remote.origin.fetch) ;;
      branch.*.remote|branch.*.merge) ;;
      *) return 1 ;;
    esac
  done <<FIN
$claves
FIN
  [ "$(git_en_copia "$copia" config --get-all remote.origin.fetch 2>/dev/null)" = "$REFERENCIAS_ORIGEN" ] || return 1
  git_en_copia "$copia" remote set-url origin "$url" >/dev/null 2>&1 || return 1
  [ "$(git_en_copia "$copia" config --get-all remote.origin.url 2>/dev/null)" = "$url" ]
}

clonar() {
  nombre="$1"
  url="$2"
  copia="$3"
  temporal="$DESTINO_REPOSITORIOS/.clonando-${copia##*/}"
  rm -rf "$temporal"
  if salida="$(git_aislado clone --quiet "$url" "$temporal" 2>&1)"; then
    mv "$temporal" "$copia"
    avisar "clonado $nombre"
  else
    rm -rf "$temporal"
    avisar "no se pudo clonar $nombre: $salida"
  fi
}

actualizar() {
  nombre="$1"
  url="$2"
  copia="$3"
  if ! estructura_permitida "$copia"; then
    avisar "$copia no es un repositorio normal; no se sincroniza"
    return
  fi
  if ! configuracion_permitida "$copia" "$url"; then
    avisar "configuración no permitida en $nombre; no se sincroniza"
    return
  fi
  if ! salida="$(git_en_copia "$copia" fetch --quiet origin 2>&1)"; then
    avisar "no se pudo traer $nombre: $salida"
    return
  fi
  if [ "$(git_en_copia "$copia" symbolic-ref -q --short HEAD 2>/dev/null)" = "giskard" ]; then
    avisar "$nombre en la rama giskard; la fusiona el servidor"
    return
  fi
  if [ -n "$(git_en_copia "$copia" status --porcelain 2>/dev/null)" ]; then
    avisar "cambios locales en $nombre; no se actualiza"
    return
  fi
  if git_en_copia "$copia" merge --quiet --ff-only '@{upstream}' >/dev/null 2>&1; then
    avisar "al día $nombre"
  else
    avisar "la historia de $nombre ha divergido; no se actualiza"
  fi
}

nombre_valido() {
  case "$1" in
    */*/*|*[!A-Za-z0-9._/-]*|.*|*/.*) return 1 ;;
    ?*/?*) return 0 ;;
    *) return 1 ;;
  esac
}

mkdir -p "$DESTINO_REPOSITORIOS"
cd "$DESTINO_REPOSITORIOS" || exit 0
for nombre in ${REPOSITORIOS:-}; do
  if ! nombre_valido "$nombre"; then
    avisar "nombre de repositorio no válido: $nombre"
    continue
  fi
  url="$ORIGEN/$nombre.git"
  copia="$DESTINO_REPOSITORIOS/${nombre##*/}"
  if [ -e "$copia" ] || [ -L "$copia" ]; then
    actualizar "$nombre" "$url" "$copia"
  else
    clonar "$nombre" "$url" "$copia"
  fi
done
exit 0
