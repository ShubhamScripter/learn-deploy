# ============================================================================
# A Dockerfile is a RECIPE. Running `docker build` executes it and produces an
# IMAGE (a frozen snapshot of a filesystem + the command to run). Running
# `docker run` turns an image into a CONTAINER (a live process).
#
#   Dockerfile  --build-->  Image  --run-->  Container
#   (recipe)                (.zip-like)      (running process)
#
# Each instruction below creates a cached LAYER. Docker reuses layers whose
# inputs did not change, which is why we copy package.json before the source:
# editing src/ then does not re-run `npm ci`, so rebuilds take ~1s not ~30s.
# ============================================================================

# ---------- Stage 1: build ----------
# "Multi-stage" build: we do installation work in one stage and copy only the
# result into a clean final stage. Build tools never reach the shipped image.
FROM node:22-alpine AS build

WORKDIR /app

# Copy ONLY the dependency manifests first (the cache trick explained above).
COPY package*.json ./

# `npm ci` installs the exact versions in package-lock.json. Use it in Docker
# and CI instead of `npm install`, which may silently upgrade packages.
# --omit=dev skips devDependencies: the production image does not need them.
RUN npm ci --omit=dev

# Now copy the application source.
COPY src ./src
COPY src/does-not-exist ./

# ---------- Stage 2: runtime ----------
FROM node:22-alpine AS runtime

# NODE_ENV=production makes Express skip dev-only work and is the convention
# every Node library checks.
ENV NODE_ENV=production
ENV PORT=3000

# APP_VERSION is passed in at build time by CI (`--build-arg`) so the running
# container can report which git commit it came from. See src/config.js.
ARG APP_VERSION=local-dev
ENV APP_VERSION=$APP_VERSION

WORKDIR /app

# The node image ships a non-root user called `node`. Running as root inside a
# container is a real security risk: a bug in your app becomes root access to
# the container. Always drop privileges.
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/src ./src
COPY --chown=node:node package*.json ./

USER node

# Documentation only -- EXPOSE does not publish anything. You still need
# `docker run -p 3000:3000`. It tells humans and some tools which port to use.
EXPOSE 3000

# Docker asks the container "are you healthy?" by running this command.
# AWS ECS can read the same result. A container that fails it gets replaced.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Run node DIRECTLY, not via `npm start`. npm would sit between the signal
# sender and your process and swallow SIGTERM, breaking graceful shutdown.
CMD ["node", "src/server.js"]
