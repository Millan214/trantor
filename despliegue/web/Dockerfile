FROM tailscale/tailscale:v1.104.7@sha256:72c1e19e0aedca96b8533bbb0b4368564410ff20b17e53b804eb6c1f04a31be4 AS tailscale

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS pwa

WORKDIR /trantor/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY servidor/web/src/protocolo.ts /trantor/servidor/web/src/protocolo.ts
COPY web/index.html web/vite.config.ts web/tsconfig.json web/tsconfig.node.json ./
COPY web/herramientas ./herramientas
COPY web/public ./public
COPY web/src ./src
RUN npm run build

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS servidor

WORKDIR /trantor/servidor/web
COPY servidor/web/package.json servidor/web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY servidor/agente/package.json /trantor/servidor/agente/package.json
COPY servidor/agente/src/firma.ts servidor/agente/src/proyectos.ts /trantor/servidor/agente/src/
COPY servidor/agente/src/turno/protocolo.ts /trantor/servidor/agente/src/turno/protocolo.ts
COPY servidor/web/tsconfig.json ./
COPY servidor/web/src ./src
RUN npm run build

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS dependencias

WORKDIR /opt/web
COPY servidor/web/package.json servidor/web/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates gosu tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=tailscale /usr/local/bin/tailscale /usr/local/bin/tailscaled /usr/local/bin/

RUN useradd --uid 10001 --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin web \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
 && mkdir -p /datos/web /datos/tailscale \
 && chown -R web:web /datos \
 && chmod 0700 /datos/web /datos/tailscale

ENV NODE_ENV=production

COPY servidor/web/package.json /opt/web/package.json
COPY --from=dependencias /opt/web/node_modules /opt/web/node_modules
COPY --from=servidor /trantor/servidor/web/dist/web/src /opt/web/dist/web/src
COPY --from=servidor /trantor/servidor/web/dist/agente/src /opt/web/dist/agente/src
COPY --from=pwa /trantor/web/dist /opt/web/publico
COPY despliegue/web/arrancar.sh /usr/local/bin/arrancar
COPY despliegue/web/arrancar-red.sh /usr/local/bin/arrancar-red
RUN chmod 0755 /usr/local/bin/arrancar /usr/local/bin/arrancar-red \
 && find / -xdev -type f -perm /6000 -exec chmod a-s {} +

WORKDIR /datos

ENTRYPOINT ["/usr/local/bin/arrancar"]
