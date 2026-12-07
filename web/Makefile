NODE := node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
PROTOCOLO := servidor/web/src/protocolo.ts
EN_NODE := MSYS_NO_PATHCONV=1 docker run --rm -v "$(CURDIR)/../$(PROTOCOLO):/trantor/$(PROTOCOLO):ro" -v "$(CURDIR):/trantor/web" -v /trantor/web/node_modules -v /trantor/web/dist -w /trantor/web $(NODE) sh -c

.PHONY: test lint build

test:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm test && npm run build >/dev/null"

lint:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run lint"

build:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run build"
