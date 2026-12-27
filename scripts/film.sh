#!/bin/sh
# Records the landing films from the web game, with no window on screen. sh scripts/film.sh [trailer|letsplay]
# Needs ffmpeg and a Mac. Output: landing/film/<name>.mp4 and .jpg (the poster).
set -e
cd "$(dirname "$0")/.."
O="${TMPDIR:-/tmp}/gastown-film"; mkdir -p "$O" landing/film
sh scripts/build-site.sh >/dev/null
[ -x "$O/film" ] && [ "$O/film" -nt scripts/film.swift ] || swiftc -O scripts/film.swift -o "$O/film"
PORT=8793
(cd dist && exec python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1) & SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
for name in ${1:-trailer letsplay}; do
    rm -rf "$O/$name"; mkdir -p "$O/$name"
    "$O/film" "http://127.0.0.1:$PORT/app/?film=$name" "$O/$name" 1280 720
    frames=$(ls "$O/$name"/*.jpg | wc -l | tr -d ' ')
    uv run --with numpy scripts/film_sound.py "$name" "$O/$name/cues.json" "$frames" "$O/$name.wav"
    # Cloudflare serves no file over 25 MB, so the long one gets a tighter ceiling.
    rate=$([ "$name" = trailer ] && echo 1800k || echo 800k)
    ffmpeg -loglevel error -y -framerate 24 -i "$O/$name/f%05d.jpg" -i "$O/$name.wav" -c:v libx264 -pix_fmt yuv420p -crf 25 -maxrate $rate -bufsize 3600k \
        -c:a aac -b:a 112k -shortest -movflags +faststart "landing/film/$name.mp4"
    poster=$([ "$name" = trailer ] && echo 170 || echo 420)
    cp "$O/$name/$(printf 'f%05d.jpg' $poster)" "landing/film/$name.jpg"
    echo "$name: $frames frames"
done
