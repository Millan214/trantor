NODE := node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
EN_NODE := MSYS_NO_PATHCONV=1 docker run --rm -v "$(CURDIR)/..:/servidor:ro" -v "$(CURDIR):/servidor/web" -v /servidor/web/node_modules -v /servidor/web/dist -w /servidor/web $(NODE) sh -c

.PHONY: test lint

test:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm test"

lint:
	$(EN_NODE) "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run lint"
