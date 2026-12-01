# Husmusikk in a container: Deno and the code, nothing else (no dependencies). amd64 and arm64 (a Pi).
#   docker compose up -d --build        (compose.yaml: this + Caddy for the certificate)
FROM denoland/deno:2.9.8

WORKDIR /app
COPY *.js deno.json ./
COPY public ./public
COPY seed ./seed
# the build's name for open pages to compare (main.js VERSION): `git describe` from compose, "dev" without
ARG VERSION=dev
RUN echo "$VERSION" > version.txt && mkdir -p state && chown -R deno:deno state

USER deno
ENV HM_HOST=0.0.0.0 HM_PORT=8796 HM_STATE=./state
EXPOSE 8796
# the same narrow permissions as the systemd unit (deploy/husmusikk.service)
CMD ["run", "--allow-net", \
  "--allow-env=HM_PORT,HM_HOST,HM_LAN_PORT,HM_STATE,HM_HL,HM_GL,HM_CRAWL,HM_CRAWL_PER_DAY,HM_BREVO_KEY,HM_ALERT_TO,HM_ALERT_FROM,HM_SMTP_USER,HM_SMTP_PASS,HM_SMTP_HOST,HM_SMTP_PORT,HM_GOOGLE_CLIENT_ID,HM_GOOGLE_CLIENT_SECRET,HM_PUBLIC_URL,HM_ALLOW", \
  "--allow-sys=networkInterfaces", "--allow-read=.", "--allow-write=./state", "main.js"]
