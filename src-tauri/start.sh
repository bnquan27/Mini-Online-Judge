set -eu
export COMPOSE_PROJECT_NAME=mini-judge-desktop APP_PORT=3030 LOCAL_DEMO=true
export CPP_IMAGE=gcc@sha256:5e927c284bf55a7dc796262e311a0703344f62f41f5621eb56843111b1d37e15
export PY_IMAGE=python@sha256:1b8094cc701da0a33fd11d116719b6e109cb7f411396ded3e325c0a7af06669d

docker info >/dev/null
echo images
for image in "$CPP_IMAGE" "$PY_IMAGE" postgres:17; do
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image" >&2
done
echo build
export TOOLS_IMAGE=sha256:pending
app=$(docker compose config --images | grep '^mini-judge-desktop:' | grep -v -- '-lsp$' | head -1)
docker image inspect "$app-tools" >/dev/null 2>&1 || docker build --target tools -t "$app-tools" . >&2
TOOLS_IMAGE=$(docker image inspect --format '{{.Id}}' "$app-tools")
docker image inspect "$app" >/dev/null 2>&1 || docker compose build app >&2
docker image inspect "$app-lsp" >/dev/null 2>&1 || docker compose build lsp >&2
echo starting
docker compose up --wait --wait-timeout 120 --no-build --pull never >&2
echo ready
read -r _ || true
