#!/bin/sh
# The zorzo-api checkout the build reads (docs/lld.md, "Stack"): a depth-1, blob-filtered, sparse clone of the
# public repository at main into .zorzo-api/, holding only the domain folder. For CI and Pages:
#   npm run fetch-api && ZORZO_API_DIR=.zorzo-api npm run build
# An existing .zorzo-api/ is replaced, so every run reads main as it is now.
set -eu

REPO="https://github.com/andrezorzo/zorzo-api.git"
BRANCH="main"
DIR=".zorzo-api"
DOMAIN="domains/zorzo/src/domain_zorzo"

cd "$(dirname "$0")/.."
rm -rf "$DIR"
git clone --quiet --depth 1 --filter=blob:none --sparse --branch "$BRANCH" "$REPO" "$DIR"
git -C "$DIR" sparse-checkout set --no-cone "/$DOMAIN/"
test -f "$DIR/$DOMAIN/domain.yaml" || { echo "fetch-zorzo-api: $DIR/$DOMAIN/domain.yaml missing after the clone" >&2; exit 1; }
echo "zorzo-api $(git -C "$DIR" rev-parse HEAD) in $DIR"
