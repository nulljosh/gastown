#!/bin/sh
# Compose the site: the landing at /, the live web game at /app (the landing embeds it). build-site.sh [out-dir]
set -e
cd "$(dirname "$0")/.."
O="${1:-dist}"
rm -rf "${O:?}" && mkdir -p "$O/app"
cp -R landing/. "$O/"
for f in index.html style.css js sprites audio icon.svg favicon.svg icon.png favicon-32.png apple-touch-icon.png privacy.html; do
  cp -R "web/$f" "$O/app/$f"
done
mkdir -p "$O/app/voice" && cp scripts/voice/*.mp3 "$O/app/voice/"   # the live playthrough speaks
echo "built $O/ (landing at /, game at /app)"
