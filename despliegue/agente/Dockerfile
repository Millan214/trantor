FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

ARG CLAUDE_CODE_VERSION=2.1.337

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git gosu tini \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
 && npm cache clean --force

RUN useradd --create-home --shell /bin/bash agente \
 && mkdir -p /datos/claude \
 && chown -R agente:agente /datos

ENV DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    CLAUDE_CONFIG_DIR=/datos/claude

COPY entrypoint.sh /entrypoint.sh
RUN chmod 0755 /entrypoint.sh

WORKDIR /datos

ENTRYPOINT ["tini", "--", "/entrypoint.sh"]
CMD ["sleep", "infinity"]
