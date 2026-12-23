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
"$hago" fmt --check *.hgo Vef/*.hgo examples/*/*.hgo bench/*.hgo apps/*/*.hgo tools/odd/*.hgo
test -z "$(gofmt -l .)" || { gofmt -l .; exit 1; }
go vet ./...
go test ./dom
GOOS=js GOARCH=wasm go vet ./dom ./gl
# and as for TinyGo, where Hago's Int is int64 (see dom/int64.go)
go test -tags hago_int64 ./dom
GOOS=js GOARCH=wasm go vet -tags hago_int64 ./dom ./gl
"$hago" test VefTest.hgo
"$hago" test -i . apps/tasks
tools/agents.sh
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
# a page and its server, which share the calls of apps/tasks/Api.hgo
"$tmp/vef" web apps/tasks -o "$tmp/pages/tasks" -base /
"$hago" build -i . apps/tasks/Server.hgo -o "$tmp/server"
"$hago" build -i . tools/odd/Main.hgo -o "$tmp/odd"
echo "ok   apps/tasks and its server"
"$tmp/vef" web apps/shop -o "$tmp/pages/shop" -base /
"$hago" build -i . apps/shop/Server.hgo -o "$tmp/shop"
echo "ok   apps/shop and its server"
# the same pages with TinyGo, if it is here
tinygo=${TINYGO:-tinygo}
if command -v "$tinygo" >/dev/null; then
  printf '%s\n' examples/*/ bench/ |
    xargs -P 4 -I{} sh -c '"$1/vef" web "$2" -o "$1/tiny/$(basename "$2")" -tinygo' sh "$tmp" {}
  "$tmp/vef" web apps/tasks -o "$tmp/tiny/tasks" -base / -tinygo
  echo "ok   every page with TinyGo"
fi
if [ -d node_modules/playwright ]; then
  node tools/browser.mjs "$tmp/pages"
  # a test, and the server it is of
  drive() {
    test=$1
    shift
    "$@" >"$tmp/server.log" &
    server=$!
    trap 'kill $server 2>/dev/null; rm -rf "$tmp"' EXIT
    for _ in $(seq 100); do grep -q serving "$tmp/server.log" && break; sleep 0.1; done
    # with the addresses of two that know of each other, if it says them
    # shellcheck disable=SC2046
    node "$test" "$(sed -n 's/^serving on //p' "$tmp/server.log")" $(sed -n 's/^two on //p' "$tmp/server.log")
    kill "$server"
  }
  # run by the browser, from nothing and from what the server made, and by the
  # server: the same page, and the same test
  drive tools/app.mjs "$tmp/server" browser 0 "$tmp/pages/tasks"
  drive tools/app.mjs "$tmp/server" rendered 0 "$tmp/pages/tasks"
  drive tools/app.mjs "$tmp/server" live 0
  drive tools/shop.mjs "$tmp/shop" browser 0 "$tmp/pages/shop"
  drive tools/shop.mjs "$tmp/shop" rendered 0 "$tmp/pages/shop"
  drive tools/shop.mjs "$tmp/shop" live 0
  drive tools/live.mjs "$tmp/odd"
  if [ -d "$tmp/tiny" ]; then
    echo "and the pages of TinyGo:"
    node tools/browser.mjs "$tmp/tiny"
    drive tools/app.mjs "$tmp/server" rendered 0 "$tmp/tiny/tasks"
  fi
fi
