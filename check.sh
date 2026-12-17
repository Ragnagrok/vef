#!/usr/bin/env bash
# Runs Vef's tests, checks that every .hgo file is as hago fmt lays it out and
# the Go as gofmt and go vet want it, and builds every example as a web page.
# If playwright is installed here (see the README), it then drives each of
# them in a browser.
#
# hago comes from $HAGO, or is built from a clone of Ragnagrok/hago next to
# this repo, or is the one on the PATH.
set -euo pipefail
cd "$(dirname "$0")"
if [ -n "${HAGO:-}" ]; then
  hago=$HAGO
elif [ -d ../hago ]; then
  (cd ../hago && cabal build -v0 exe:hago)
  hago=$(cd ../hago && cabal list-bin -v0 exe:hago)
else
  hago=hago
fi
export HAGO=$hago
"$hago" fmt --check *.hgo Vef/*.hgo examples/*/*.hgo bench/*.hgo
test -z "$(gofmt -l .)" || { gofmt -l .; exit 1; }
go vet ./...
go test ./dom
GOOS=js GOARCH=wasm go vet ./dom ./gl
"$hago" test
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
go build -o "$tmp/vef" ./cmd/vef
for example in examples/*/; do
  name=$(basename "$example")
  "$tmp/vef" web "$example" -o "$tmp/pages/$name"
  echo "ok   $name"
done
"$tmp/vef" web bench -o "$tmp/pages/bench"
echo "ok   bench"
# a program of its own, with Vef as its package
mkdir "$tmp/own"
cp examples/buttons/Main.hgo "$tmp/own/"
(cd "$tmp/own" && go mod init example.com/own 2>/dev/null &&
  go mod edit -require github.com/Ragnagrok/vef@v0.0.0 -replace "github.com/Ragnagrok/vef=$OLDPWD" && "$tmp/vef" web . -o "$tmp/pages/own")
echo "ok   a program with Vef as a package"
if [ -d node_modules/playwright ]; then
  node tools/browser.mjs "$tmp/pages"
fi
