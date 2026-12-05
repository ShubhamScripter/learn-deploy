# 1. Docker, from zero

You know Node. So start from the problem Docker solves.

## The problem

You run `node src/server.js` and it works. You send the code to a colleague and
it breaks. Their Node is v18, yours is v22. They have a different OpenSSL. Their
`PORT` is taken. The server you deploy to has none of your environment at all.

"Works on my machine" is not a joke, it is a packaging failure. You shipped your
*code* but not the *environment the code needs*.

## The idea

A **container** is your code plus the entire userland it needs — Node binary,
libraries, files — packaged into one artifact that runs identically anywhere.
It is not a virtual machine: there is no guest OS, no boot, it shares the host
kernel. That is why it starts in milliseconds instead of a minute.

Three words you must keep straight:

| Word | What it is | Analogy |
|---|---|---|
| **Dockerfile** | A text recipe with build steps | A class definition |
| **Image** | The built, frozen, read-only result | The compiled artifact |
| **Container** | A running instance of an image | An object, a live process |

```
Dockerfile  --docker build-->  Image  --docker run-->  Container
```

One image → many containers. That is how you scale: run the same image ten times.

## Read the Dockerfile

Open [Dockerfile](../Dockerfile). Every line is commented. The four ideas worth
internalising:

**1. Layer caching.** Each instruction makes a layer. Docker reuses a layer if
its inputs did not change. That is why we copy `package*.json` and run `npm ci`
*before* copying `src/`. Edit a route, rebuild: the dependency layer is reused
and the build takes a second. Copy everything first and every rebuild
reinstalls `node_modules`.

**2. Multi-stage builds.** We install in a `build` stage and copy only the
result into a fresh `runtime` stage. Build tooling never ships to production.
Smaller image, smaller attack surface.

**3. Run as non-root.** `USER node`. A container running as root means a bug in
your app is root inside that container. Never skip this.

**4. `CMD ["node", "src/server.js"]`, not `npm start`.** npm sits between the
signal sender and your process and swallows `SIGTERM`, which breaks graceful
shutdown — the thing that stops users seeing dropped requests during a deploy.
See the `SIGTERM` handler in [src/server.js](../src/server.js).

## Do it

```bash
docker build -t learn-deploy:local .
docker run -d --name api -p 3000:3000 learn-deploy:local
curl localhost:3000/
```

Or just run the guided script, which does all of this and explains as it goes:

```bash
bash scripts/local-docker.sh
```

`-p 3000:3000` is `host:container`. Without it the container is running but
nothing can reach it. The container has its own network namespace; that flag
punches a hole from your laptop into it.

## The commands you will actually use

```bash
docker ps                 # running containers
docker ps -a              # including stopped ones
docker images             # images you have built
docker logs -f api        # follow stdout (this is why apps log to stdout)
docker exec -it api sh    # shell INSIDE a running container
docker stop api           # SIGTERM, then SIGKILL after 10s
docker rm -f api          # delete the container
docker system prune -a    # reclaim disk (deletes unused images -- careful)
```

`docker exec -it api sh` is the one that makes it click. You are inside a tiny
Linux filesystem that contains only your app. Run `ls /app`, `whoami`, `ps aux`.

## Prove containers are disposable

```bash
curl -X POST localhost:3000/api/notes -H 'content-type: application/json' -d '{"text":"gone soon"}'
docker restart api && sleep 3
curl localhost:3000/api/notes
```

Your note is gone. [src/routes/notes.js](../src/routes/notes.js) stores notes in
a plain JS array — in the container's RAM. This is deliberate and it is the most
important lesson in the whole project:

> **Containers are cattle, not pets.** They are killed and replaced constantly —
> on every deploy, every scale-up, every health-check failure. Anything you want
> to keep must live *outside* the container: RDS, DynamoDB, S3, Redis.

Internalise this now, because on AWS it is not optional.

## Common beginner errors

| Symptom | Cause |
|---|---|
| Container runs, `curl` refuses to connect | Forgot `-p`, or the app bound `127.0.0.1` instead of `0.0.0.0` |
| Every build is slow | Copying source before `npm ci`, or no `.dockerignore` |
| Image is 1.5 GB | Used `node:22` instead of `node:22-alpine`, or no multi-stage build |
| Works locally, crashes on AWS | Built on an ARM Mac without `--platform linux/amd64` |
| Deploys drop requests | No `SIGTERM` handler, or started via `npm start` |

Next: [2. Deploying to AWS](./02-aws.md)
