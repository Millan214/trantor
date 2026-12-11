FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS construccion

RUN apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /construccion
COPY servidor/agente/package.json servidor/agente/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY servidor/agente/tsconfig.json ./
COPY servidor/agente/src ./src
COPY servidor/agente/tests ./tests
RUN npm test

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
    CLAUDE_CONFIG_DIR=/datos/claude \
    GIT_TERMINAL_PROMPT=0 \
    GIT_CONFIG_COUNT=2 \
    GIT_CONFIG_KEY_0=credential.helper \
    GIT_CONFIG_VALUE_0= \
    GIT_CONFIG_KEY_1=credential.https://github.com.helper \
    GIT_CONFIG_VALUE_1=/usr/local/bin/credencial-github \
    REPOSITORIOS="Millan214/boveda Millan214/trantor"

COPY despliegue/agente/entrypoint.sh /entrypoint.sh
COPY despliegue/agente/credencial-github.sh /usr/local/bin/credencial-github
COPY despliegue/agente/sincronizar-repositorios.sh /usr/local/bin/sincronizar-repositorios
COPY despliegue/agente/managed-settings.json /etc/claude-code/managed-settings.json
COPY servidor/agente/package.json /opt/agente/package.json
COPY --from=construccion /construccion/dist/src /opt/agente/src
RUN chmod 0755 /entrypoint.sh /usr/local/bin/credencial-github /usr/local/bin/sincronizar-repositorios /etc/claude-code \
 && chmod 0644 /etc/claude-code/managed-settings.json \
 && find / -xdev -type f -perm /6000 -exec chmod a-s {} +

WORKDIR /datos

ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "/opt/agente/src/principal.js"]
