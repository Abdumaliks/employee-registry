#!/bin/sh
# Демо-ролик для README: записать сценарий и сделать из него GIF и MP4.
#   docker compose up -d                                   # система должна работать
#   pnpm --filter @employee-registry/web demo:record       # запись (apps/web/demo/demo.spec.ts)
#   scripts/make-demo-gif.sh                               # → docs/demo/demo.gif и demo.mp4
# Нужен ffmpeg.
set -eu
cd "$(dirname "$0")/.."
VIDEO=$(find apps/web/demo-results -name 'video.webm' -print -quit)
[ -n "$VIDEO" ] || { echo "Нет записи: сначала pnpm --filter @employee-registry/web demo:record" >&2; exit 1; }
mkdir -p docs/demo

# GIF: 960 px, 8 кадров в секунду, своя палитра — текст остаётся читаемым при малом размере файла.
ffmpeg -loglevel error -y -i "$VIDEO" \
  -vf "fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  docs/demo/demo.gif

# MP4 (H.264) — полное качество для просмотра по ссылке.
ffmpeg -loglevel error -y -i "$VIDEO" -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p \
  -movflags +faststart -an docs/demo/demo.mp4

ls -lh docs/demo/demo.gif docs/demo/demo.mp4
