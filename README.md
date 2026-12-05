# learn-deploy

A deliberately tiny Node/Express API that exists to teach three things:

1. **Docker** — packaging an app into an image and running it as a container
2. **AWS** — getting that image onto ECR and running it on App Runner or ECS Fargate
3. **CI/CD** — a GitHub Actions pipeline that tests, builds and deploys on push

You only need to know Node. Everything else is explained from scratch in
[docs/](./docs/), and every config file in the repo is heavily commented —
the comments are the lesson, so read the files rather than just running them.

## Start here

| Step | Doc |
|---|---|
| 1 | [Docker, from zero](./docs/01-docker.md) |
| 2 | [Getting the image onto AWS](./docs/02-aws.md) |
| 3 | [CI/CD](./docs/03-cicd.md) |

## Run it locally (no Docker)

```bash
npm install
npm start           # http://localhost:3000
npm test            # 5 tests, plain node:test, no Jest
```

## Run it in Docker

```bash
bash scripts/local-docker.sh     # builds, runs, curls, and explains each step
```

or by hand:

```bash
docker build -t learn-deploy:local .
docker run -d --name api -p 3000:3000 learn-deploy:local
curl localhost:3000/
docker logs -f api
docker rm -f api
```

## The API

| Method | Path | What it does |
|---|---|---|
| GET | `/` | Greeting + version + **`servedBy`**, the container's hostname |
| GET | `/healthz` | Health check. Docker, ECS and the load balancer poll this. |
| GET | `/api/notes` | List notes |
| POST | `/api/notes` | Create one — `{"text":"..."}` |
| DELETE | `/api/notes/:id` | Delete one |

`servedBy` is the teaching tool: run several containers behind a load balancer,
refresh, and watch the value change. That is load balancing, visible.

## What each file is for

```
src/
  server.js              listens; handles SIGTERM for graceful shutdown
  app.js                 routes; logs JSON to stdout (never to a file)
  config.js              all config from env vars -- one image, many environments
  routes/notes.js        in-memory store, to prove containers are disposable
test/api.test.js         node:test suite; the gate CI runs
Dockerfile               multi-stage, non-root, layer-cached, healthchecked
.dockerignore            keeps the build context small and secrets out
docker-compose.yml       local convenience only; AWS does not use it
infra/task-definition.json   the ECS "docker run", as JSON
scripts/local-docker.sh      guided local build + run
scripts/deploy-manual.sh     deploy to AWS by hand, once, before automating
.github/workflows/ci.yml      test + build + smoke-test, on every push
.github/workflows/deploy.yml  build + push to ECR + roll out on ECS, on main
```

## The four ideas that matter

- **One image, many environments.** Config comes from env vars, never from code.
  The image you tested is the exact image that reaches production.
- **Containers are disposable.** They are killed and replaced constantly. State
  lives outside them — RDS, DynamoDB, S3. Restart the container and watch your
  notes vanish; that is the lesson, not a bug.
- **Health checks make deploys safe.** `/healthz` is what lets AWS detect a bad
  release and keep the old one serving. No health check, no automatic rollback.
- **Tag images with the git SHA.** `latest` cannot be rolled back to, because it
  has no name. A SHA tag makes every deploy identifiable and reversible.

## Cost warning

AWS is not free past the trial tier. Set a **billing budget alarm before you
start**, and delete the App Runner service / ECS service / load balancer when
you finish a session. An idle ALB alone is about $16/month.
