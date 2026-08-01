#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE="${IMAGE:-stake-vault-anchor:0.31.1}"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build -f "$ROOT/Dockerfile.build" -t "$IMAGE" "$ROOT"
fi

docker run --rm \
  -v "${ROOT}:/workdir" \
  -w /workdir \
  "$IMAGE" \
  anchor build
