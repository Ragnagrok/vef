#!/usr/bin/env bash
# Copies Vef's page and its examples to the website, hago.ragnagrok.com, which
# lives in the Ragnagrok/ragnagrok-web monorepo (apps/hago-book):
#
#   HAGO=path/to/hago TINYGO=path/to/tinygo tools/publish-site.sh ../ragnagrok-web
#
#   docs/site.md             ->  content/vef.md
#   examples/examples.json   ->  content/vef/examples.json
#   examples/NAME/Main.hgo   ->  content/vef/NAME.hgo, the code next to each one
#   examples/NAME, built     ->  public/vef/NAME/
#   docs/icon.svg            ->  public/vef.svg
#
# Then build and commit there. The examples are built with TinyGo, on the PATH or
# in TINYGO, which makes each some 0.6 MB (130 KB compressed) in place of 3.5, and
# the site is a git repository. A build of the same sources is the same bytes, so
# publishing again changes nothing that git sees.
set -euo pipefail
web=$(cd "${1:?usage: tools/publish-site.sh PATH-TO-RAGNAGROK-WEB}" && pwd)
cd "$(dirname "$0")/.."
app="$web/apps/hago-book"
[ -d "$app" ] || { echo "no apps/hago-book in $web" >&2; exit 1; }

# The list has every example, and nothing else.
listed=$(grep -o '"name": "[^"]*"' examples/examples.json | cut -d'"' -f4 | sort)
there=$(cd examples && ls -d */ | tr -d / | sort)
[ "$listed" = "$there" ] || { echo "examples/examples.json does not have the examples that are there" >&2; exit 1; }

# Build them all first, so a failure leaves the site as it was.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
go build -o "$tmp/vef" ./cmd/vef
for e in $there; do
  "$tmp/vef" web "examples/$e" -o "$tmp/pages/$e" -tinygo
done

rm -rf "$app/public/vef" "$app/content/vef"
mkdir -p "$app/content/vef"
cp -r "$tmp/pages" "$app/public/vef"
for e in $there; do cp "examples/$e/Main.hgo" "$app/content/vef/$e.hgo"; done
cp examples/examples.json "$app/content/vef/"
cp docs/site.md "$app/content/vef.md"
cp docs/icon.svg "$app/public/vef.svg"
echo "copied vef.md and $(echo "$there" | wc -l) examples ($(du -sh "$app/public/vef" | cut -f1)) to $app"
