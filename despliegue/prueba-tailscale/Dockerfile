FROM tailscale/tailscale:v1.104.7@sha256:72c1e19e0aedca96b8533bbb0b4368564410ff20b17e53b804eb6c1f04a31be4 AS tailscale

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=tailscale /usr/local/bin/tailscale /usr/local/bin/tailscaled /usr/local/bin/

RUN useradd --create-home --shell /usr/sbin/nologin prueba

WORKDIR /app
COPY servidor.mjs ./
COPY publico ./publico
COPY arrancar.sh /usr/local/bin/arrancar-prueba
RUN chmod 0755 /usr/local/bin/arrancar-prueba

USER prueba

ENTRYPOINT ["tini", "--", "/usr/local/bin/arrancar-prueba"]
