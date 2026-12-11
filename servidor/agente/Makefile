NODE := node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
EN_NODE := MSYS_NO_PATHCONV=1 docker run --rm -v "$(CURDIR):/agente" -v /agente/node_modules -v /agente/dist -w /agente $(NODE) sh -c

.PHONY: test lint

test:
	$(EN_NODE) "apt-get update -qq >/dev/null && apt-get install -y -qq --no-install-recommends git >/dev/null && npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm test"

lint:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run lint"
