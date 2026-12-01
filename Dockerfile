# Husmusikk in a container: Deno and the code. amd64 and arm64 (a Pi).
#   docker compose up -d --build        (compose.yaml: this + Caddy + oauth2-proxy)
FROM denoland/deno:2.9.8

WORKDIR /app
COPY deno.json deno.lock ./
COPY *.js ./
COPY public ./public
COPY seed ./seed
# the dependencies (deno.json imports, pinned in deno.lock) fetched at build time, not at every start
RUN deno cache --frozen main.js notify.js seed.js
# the build's name for open pages to compare (main.js VERSION): `git describe` from compose, "dev" without
ARG VERSION=dev
RUN echo "$VERSION" > version.txt && mkdir -p state && chown -R deno:deno state

USER deno
ENV HM_HOST=0.0.0.0 HM_PORT=8796 HM_STATE=./state
EXPOSE 8796
# the same permissions as the systemd unit (deploy/husmusikk.service); env is open because npm packages
# (nodemailer) read their own variables
CMD ["run", "--frozen", "--allow-net", "--allow-env", "--allow-sys=networkInterfaces,hostname", "--allow-read=.", "--allow-write=./state", "main.js"]
