#!/usr/bin/env bash
# Deploy to AWS BY HAND, once. Do this before you automate it with CI/CD --
# a pipeline is just these same commands run by a robot. If you cannot do it
# manually, you cannot debug the pipeline.
#
# Prerequisites: AWS CLI installed and `aws configure` done.
# Usage:  bash scripts/deploy-manual.sh
set -euo pipefail

REGION="${AWS_REGION:-ap-south-1}"
REPO="learn-deploy"
CLUSTER="learn-deploy-cluster"
SERVICE="learn-deploy-service"

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%s)

echo "==> Account $ACCOUNT_ID / region $REGION / tag $TAG"

# ECR is AWS's private Docker Hub. An image must live in a registry before
# AWS can run it -- your laptop's local image is invisible to AWS.
echo "==> Creating the ECR repository (ignored if it already exists)"
aws ecr describe-repositories --repository-names "$REPO" --region "$REGION" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "$REPO" --region "$REGION" >/dev/null

echo "==> Logging Docker in to ECR"
aws ecr get-login-password --region "$REGION" \
  | docker login --username AWS --password-stdin "$REGISTRY"

echo "==> Building for linux/amd64"
# IMPORTANT: build for the architecture AWS will run. If you are on an ARM Mac
# and skip --platform, the image will not start on an x86 Fargate task.
docker build --platform linux/amd64 --build-arg APP_VERSION="$TAG" \
  -t "$REGISTRY/$REPO:$TAG" -t "$REGISTRY/$REPO:latest" .

echo "==> Pushing to ECR"
docker push "$REGISTRY/$REPO:$TAG"
docker push "$REGISTRY/$REPO:latest"

echo "==> Telling ECS to roll out the new image"
# --force-new-deployment makes ECS start fresh tasks that pull :latest again.
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" \
  --force-new-deployment --region "$REGION" >/dev/null

echo "==> Waiting for the rollout to finish (this takes a few minutes)"
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION"

echo "==> Deployed $REPO:$TAG"
