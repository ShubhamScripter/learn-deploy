#!/usr/bin/env bash
# Build and run the image locally, then prove it works.
# Usage:  bash scripts/local-docker.sh
set -euo pipefail

IMAGE="learn-deploy:local"
NAME="learn-deploy-local"

echo "==> 1. Building the image (Dockerfile -> image)"
docker build --build-arg APP_VERSION="local-$(date +%H%M%S)" -t "$IMAGE" .

echo "==> 2. Removing any previous container with the same name"
docker rm -f "$NAME" >/dev/null 2>&1 || true

echo "==> 3. Running the image (image -> container)"
#   -d          detached (in the background)
#   -p 3000:3000  forward localhost:3000 into the container
#   --name      a friendly handle instead of a random ID
docker run -d --name "$NAME" -p 3000:3000 -e NODE_ENV=production "$IMAGE"

echo "==> 4. Waiting for the health check to pass"
for i in $(seq 1 20); do
  if curl -fs http://localhost:3000/healthz >/dev/null 2>&1; then
    echo "    healthy after ${i}s"
    break
  fi
  sleep 1
done

echo "==> 5. Hitting the API"
curl -s http://localhost:3000/ ; echo
curl -s -X POST http://localhost:3000/api/notes \
  -H 'content-type: application/json' \
  -d '{"text":"my first containerised note"}' ; echo
curl -s http://localhost:3000/api/notes ; echo

cat <<TIP

Done. Useful next commands:
  docker ps                      # what is running
  docker logs -f $NAME           # follow the logs (stdout from your app)
  docker exec -it $NAME sh       # get a shell INSIDE the container
  docker stop $NAME              # stop it
  docker rm -f $NAME             # delete the container
  docker images                  # list images you have built

Try this to see that containers are disposable:
  curl -X POST localhost:3000/api/notes -H 'content-type: application/json' -d '{"text":"gone soon"}'
  docker restart $NAME && sleep 3 && curl localhost:3000/api/notes
  -> your note vanished, because it only lived in the container's RAM.
TIP
