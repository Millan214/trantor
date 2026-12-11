SHELLCHECK := koalaman/shellcheck:v0.10.0@sha256:2097951f02e735b613f4a34de20c40f937a6c8f18ecb170612c88c34517221fb
HADOLINT := hadolint/hadolint:v2.12.0@sha256:30a8fd2e785ab6176eed53f74769e04f125afb2f74a6c52aef7d463583b6d45e

# En Git Bash, MSYS convierte "-w /mnt" en "C:/Program Files/Git/mnt" y docker falla.
export MSYS_NO_PATHCONV := 1

.PHONY: test lint

test:
	sh agente/tests/prueba-contenedor.sh
	sh agente/tests/prueba-enlace-proc.sh
	sh agente/tests/prueba-permisos-boveda.sh
	sh prueba-tailscale/tests/prueba-contenedor.sh
	sh web/tests/prueba-contenedor.sh
	@if command -v powershell >/dev/null 2>&1; then powershell -NoProfile -ExecutionPolicy Bypass -File copias/tests/prueba-copias.ps1; else echo "prueba-copias omitida: no hay powershell"; fi

lint:
	docker run --rm -v "$(CURDIR)/agente:/mnt" -w /mnt $(SHELLCHECK) entrypoint.sh credencial-github.sh sincronizar-repositorios.sh tests/prueba-contenedor.sh tests/prueba-enlace-proc.sh tests/prueba-permisos-boveda.sh
	docker run --rm -v "$(CURDIR)/prueba-tailscale:/mnt" -w /mnt $(SHELLCHECK) arrancar.sh tests/prueba-contenedor.sh
	docker run --rm -v "$(CURDIR)/web:/mnt" -w /mnt $(SHELLCHECK) arrancar.sh arrancar-red.sh tests/prueba-contenedor.sh tests/tailscale-falso.sh
	docker run --rm -i $(HADOLINT) hadolint --ignore DL3008 - < agente/Dockerfile
	docker run --rm -i $(HADOLINT) hadolint --ignore DL3008 - < prueba-tailscale/Dockerfile
	docker run --rm -i $(HADOLINT) hadolint --ignore DL3008 - < web/Dockerfile
