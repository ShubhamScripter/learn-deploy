# 3. CI/CD

You can now deploy by hand. CI/CD is handing those exact commands to a robot
that never forgets a step, never skips the tests, and never deploys from a dirty
working directory.

## The two halves

**CI — Continuous Integration.** Runs on *every push and every PR*. Installs,
tests, builds the image, smoke-tests it. Deploys nothing. It is a **gate**: it
answers "is this safe to ship?"

**CD — Continuous Deployment.** Runs *only on `main`, only after CI passes*.
Builds, pushes to ECR, tells ECS to roll out.

If a human must click "approve" before production, that is Continuous
*Delivery*. One line in [deploy.yml](../.github/workflows/deploy.yml) switches
between them — the commented-out `environment: production`.

## The pipeline

```
   git push
      |
      v
  [ CI ]  install -> test -> build image -> smoke-test container
      |                                          |
   on a branch/PR                            on main
      |                                          |
   stop here                                     v
   (red X on the PR)                    [ CD ]  build --platform linux/amd64
                                                 push to ECR (tag = git SHA)
                                                 render new task definition
                                                 ecs update-service
                                                 wait for stability
                                                      |
                                        healthy? -> live
                                        unhealthy? -> rollout fails,
                                                      old version keeps serving
```

## Read the workflows

[.github/workflows/ci.yml](../.github/workflows/ci.yml) — the gate.
[.github/workflows/deploy.yml](../.github/workflows/deploy.yml) — the delivery.

Both are fully commented. GitHub Actions vocabulary, which is most of the
confusion:

- **workflow** — one YAML file in `.github/workflows/`.
- **`on:`** — the trigger. `push`, `pull_request`, `workflow_dispatch` (a manual
  button in the Actions tab).
- **job** — runs on a fresh blank VM. Jobs run in parallel unless you add
  `needs:`. "Fresh" matters: nothing persists between jobs unless you pass it.
- **step** — one command (`run:`) or one reusable action (`uses:`).
- **secrets** — `${{ secrets.FOO }}`, set in repo Settings → Secrets and
  variables → Actions. Masked in logs.

## Four decisions in there worth understanding

**1. Tag with the git SHA, never only `latest`.**

```bash
TAG=${GITHUB_SHA::7}
```

`latest` is a moving target — you cannot tell which code is running, and you
cannot roll back to "the previous latest" because it has no name. A SHA tag
means every deploy is identifiable and reversible. Rollback becomes: point the
task definition at the old SHA.

**2. No AWS keys stored in GitHub (OIDC).**

```yaml
permissions:
  id-token: write
```

The old way was to paste an AWS access key into GitHub secrets — a permanent
credential sitting in a third-party system, leakable, rarely rotated. Instead,
GitHub mints a short-lived identity token, and an IAM role in your account is
configured to trust tokens from *your specific repo*. The job gets credentials
that expire in an hour. Nothing long-lived exists anywhere.

Setup, once, in your AWS account:

- IAM → Identity providers → Add provider → OpenID Connect
  - URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`
- Create a role trusting that provider, with a condition restricting
  `token.actions.githubusercontent.com:sub` to `repo:YOUR_USER/YOUR_REPO:*`
  (restrict it, or any repo on GitHub could assume your role)
- Attach permissions for ECR push and `ecs:UpdateService` / `ecs:RegisterTaskDefinition`
- Put the role ARN in GitHub secrets as `AWS_ROLE_ARN`

**3. `wait-for-service-stability: true`.**

Without it the job goes green the moment AWS *accepts* the request — you learn
nothing about whether it worked. With it, the job fails when the new tasks never
go healthy, so a red pipeline means a real failed deploy. Meanwhile ECS keeps
the old tasks serving. This is the automatic rollback, and it only works because
`/healthz` exists.

**4. Tests run again in the deploy job.** Cheap insurance. Never deploy
something that was not tested in that same run.

## Wire it up

```bash
git init && git add -A && git commit -m "learn docker, aws and ci/cd"
gh repo create learn-deploy --private --source=. --push
```

Push to a branch and open a PR: CI runs, and you get a green tick or a red X on
the PR itself. Merge to `main`: CD runs. Watch it live in the **Actions** tab.

Edit `env:` at the top of `deploy.yml` to match your real region, cluster and
service names, and fill in the `<PLACEHOLDER>` values in
[infra/task-definition.json](../infra/task-definition.json).

## Try breaking it on purpose

This is where the learning is. Do all four.

1. **Break a test** — change an assertion in `test/api.test.js`, push to a
   branch. CI goes red; the PR is blocked. Nothing reached AWS.
2. **Break the build** — `COPY src/does-not-exist ./` in the Dockerfile. Tests
   pass, the image build fails. This is why CI builds the image.
3. **Break the runtime** — `throw new Error('boom')` at the top of
   `src/server.js`. Tests and build pass; the *smoke test* catches it. Three
   different gates, three different classes of bug.
4. **Break the deploy** — set the task definition's `containerPort` to 9999.
   The task starts, the health check never passes, `wait-for-service-stability`
   times out, the job fails — and your old version is still serving traffic.
   Then go look at the URL and confirm it still works. That is the whole point.

## What a real pipeline adds

You now have the skeleton. Production pipelines layer on:

- **Linting and type checks** as additional gates
- **A staging environment** — deploy to staging, run integration tests, promote
- **Infrastructure as Code** — Terraform or CDK, so the AWS setup you clicked
  through in the console is itself version-controlled and reviewable
- **Image scanning** — ECR scan-on-push, or Trivy in CI, to flag CVEs
- **Blue/green deploys** via CodeDeploy — shift traffic gradually, auto-rollback
- **Observability** — CloudWatch alarms, distributed tracing, error tracking

Every one of those is an addition to the loop you already understand:
**test → build → push → roll out → verify healthy.**
