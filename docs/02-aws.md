# 2. Getting the image onto AWS

Your image works locally. Now it has to run on someone else's computer, forever,
reachable from the internet.

## The one thing that must click first

**AWS cannot see the image on your laptop.** `docker images` is a local cache.
To run your image, AWS must *pull* it from a registry it can reach.

That registry is **ECR** (Elastic Container Registry) — a private Docker Hub
inside your AWS account. So every deployment, no matter which service runs it,
is the same three beats:

```
build image  ->  push to ECR  ->  tell a compute service to run that image
```

Everything else is detail.

## Which compute service?

| Service | What it is | Use it when |
|---|---|---|
| **App Runner** | Give it an ECR image, get an HTTPS URL. Networking, TLS, scaling, load balancing all handled. | Learning. A simple HTTP API. |
| **ECS + Fargate** | You define a task, AWS runs containers on servers you never see. You wire up VPC, subnets, security groups, ALB. | Real production. The industry default. |
| **EKS** | Managed Kubernetes. | Large teams, many services, k8s expertise on staff |
| **EC2** | A raw Linux VM. You install Docker and babysit it yourself. | You need control over the host |
| **Lambda** | Functions, not long-running servers. | Event-driven, spiky, infrequent work |

**Do App Runner first.** It takes 10 minutes and gives you a working URL, which
means you learn the build-push-run loop without simultaneously fighting VPCs.
Then do ECS, where the same loop is buried under networking.

## Setup (once)

1. Create an AWS account. **Set a billing alarm immediately** — Billing →
   Budgets → a $5 monthly budget with an email alert.
2. Install the AWS CLI, then `aws configure` — region (e.g. `ap-south-1`),
   plus an access key from IAM.
3. Do not use the root account for daily work. Create an IAM user.

Cost note: App Runner's smallest size is roughly $5–10/month if left running.
ECS Fargate at 0.25 vCPU is similar, plus ~$16/month if you add a load balancer.
**Delete things when you finish a lesson.** See the teardown section below.

## Path A — App Runner (start here)

```bash
REGION=ap-south-1
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

# 1. Create the registry repo (once)
aws ecr create-repository --repository-name learn-deploy --region $REGION

# 2. Log Docker in to it. ECR needs a token, not a password; it expires in 12h.
aws ecr get-login-password --region $REGION \
  | docker login --username AWS --password-stdin $REGISTRY

# 3. Build for AWS's CPU architecture, not your laptop's.
#    On an Apple Silicon Mac, omitting --platform produces an ARM image that
#    will not start on x86 Fargate. Classic, maddening, silent failure.
docker build --platform linux/amd64 --build-arg APP_VERSION=v1 \
  -t $REGISTRY/learn-deploy:v1 .

# 4. Push
docker push $REGISTRY/learn-deploy:v1
```

Then in the console: **App Runner → Create service → Container registry →
Amazon ECR →** pick your image. Set **port 3000** and health check path
`/healthz`. Create. In a few minutes you get an HTTPS URL.

```bash
curl https://xxxx.ap-south-1.awsapprunner.com/
```

That is your container, running on AWS, reachable from anywhere. You have
deployed a Docker image. The rest is refinement.

## Path B — ECS + Fargate (the real one)

Vocabulary, in the order the pieces nest:

- **Cluster** — a namespace. On Fargate it is just a logical grouping, no servers.
- **Task definition** — the JSON equivalent of your `docker run` command: which
  image, CPU, memory, ports, env vars, where logs go. See
  [infra/task-definition.json](../infra/task-definition.json). It is
  **immutable**: deploying means creating a new *revision* pointing at a new tag.
- **Task** — one running container (or group). The thing that gets replaced.
- **Service** — a supervisor that keeps N tasks running and replaces unhealthy
  ones. This is what gives you self-healing and rolling deploys.
- **ALB** — Application Load Balancer. The public entry point; spreads traffic
  across tasks and runs its own health checks.

Two IAM roles that beginners conflate constantly:

- **Task execution role** — used by *ECS itself* to pull your image from ECR and
  write logs to CloudWatch. Attach `AmazonECSTaskExecutionRolePolicy`.
- **Task role** — used by *your application code* to call AWS APIs (S3, etc.).

The console's "Create cluster" and "Create service" wizards will create the VPC,
subnets, security group and ALB for you. Use them the first time. Key settings:

- Container port **3000**, matching `EXPOSE` and `PORT`.
- Security group: allow inbound 80/443 from anywhere to the ALB, and 3000 from
  the ALB's security group to the tasks. Not 3000 from the internet.
- Target group health check path: **`/healthz`**.
- Tasks in **private** subnets, ALB in **public** ones (or public subnets with
  "assign public IP" on while learning).

Deploy a new version by hand once, so the pipeline is not magic:

```bash
bash scripts/deploy-manual.sh
```

Read that script. The pipeline in chapter 3 runs exactly those commands.

## Health checks are the safety net

`/healthz` in [src/app.js](../src/app.js) looks trivial, but it is what makes
deployment safe. ECS and the ALB call it constantly. If a new task never returns
200, ECS **stops the rollout and keeps the old version serving traffic**. Your
bad deploy never reaches users. No health check means no automatic rollback.

Keep it fast and dependency-free. If `/healthz` checks your database, a brief DB
hiccup makes AWS kill every healthy container you have.

## Where the logs are

Anything printed to stdout goes to **CloudWatch Logs**, group `/ecs/learn-deploy`.
That is exactly why [src/app.js](../src/app.js) logs JSON to stdout and never to
a file — a file inside a container dies with the container.

```bash
aws logs tail /ecs/learn-deploy --follow --region ap-south-1
```

## When a task will not start

Read the **"Stopped reason"** on the task in the console. The usual suspects:

| Message | Cause |
|---|---|
| `CannotPullContainerError` | Task execution role lacks ECR permission, or no route to ECR from a private subnet |
| `exec format error` | ARM image on x86 Fargate — rebuild with `--platform linux/amd64` |
| Task starts then stops, over and over | App crashed. Read CloudWatch logs. |
| Task runs, ALB says unhealthy | Port mismatch, wrong health path, or app bound to `127.0.0.1` not `0.0.0.0` |
| `ResourceInitializationError` on logs | Log group missing and `awslogs-create-group` not set |

## Tear it down

Billing is the real risk of learning AWS. When you stop for the day:

- App Runner: delete the service (pausing still bills for provisioned capacity).
- ECS: set the service's desired count to 0, or delete the service; delete the
  ALB — an idle ALB bills ~$16/month on its own.
- ECR: delete old images, or add a lifecycle policy to keep the last 5.
- Check **Billing → Cost Explorer** a day later to confirm it is actually zero.

Next: [3. CI/CD](./03-cicd.md)
