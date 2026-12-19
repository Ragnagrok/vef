#!/usr/bin/env bash
# The program and the test of AGENTS.md, as they stand there: they compile, they
# are laid out as hago fmt does, and the test passes. check.sh runs it.
set -euo pipefail
cd "$(dirname "$0")/.."
hago=${HAGO:-hago}
dir=$(mktemp -d ./.agents-XXXX)
trap 'rm -rf "$dir"' EXIT
awk -v dir="$dir" '/^```haskell$/ { n++; inside = 1; next } /^```$/ { inside = 0 } inside { print > (dir "/" n ".hgo") }' AGENTS.md
mv "$dir/1.hgo" "$dir/Main.hgo"
mv "$dir/2.hgo" "$dir/PageTest.hgo"
"$hago" fmt --check "$dir"/*.hgo
"$hago" check -i . "$dir/Main.hgo"
# the module that the test imports is the same without its main
sed -e 's/^module Main where/module Page where/' -e '/^main ::/,/^$/d' "$dir/Main.hgo" >"$dir/Page.hgo"
"$hago" test -i . "$dir" >/dev/null
echo "ok   AGENTS.md's program and its test"
