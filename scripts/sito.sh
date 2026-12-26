#!/usr/bin/env bash
# Trasforma una repo in una cartella di file statici. Uso: sito.sh <sorgente> <uscita>
set -euo pipefail
da="$(realpath "$1")"; mkdir -p "$2"; a="$(realpath "$2")"; cd "$da"
ha() { node -e 'const p=require("./package.json");process.exit((process.argv[1]==="expo"?{...p.dependencies}.expo:p.scripts?.build)?0:1)' "$1"; }
installa() { if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi; }
fuori=""
if [ -f package.json ] && ha expo; then installa; npx expo export --platform web --output-dir dist; fuori=dist
elif [ -f package.json ] && ha build; then installa; npm run build; for d in dist build out; do [ -f "$d/index.html" ] && fuori="$d" && break; done
elif [ -f index.html ]; then fuori=.
elif [ -f public/index.html ]; then fuori=public
fi
[ -n "$fuori" ] && [ ! -d "$fuori/server" ] || { echo "::error::Non trovo un sito statico: serve index.html, oppure un comando build che lo produca"; exit 1; }
# Restano fuori file nascosti, dipendenze, documenti interni e collegamenti simbolici.
( cd "$fuori" && find . \( -name '.?*' -o -name node_modules \) -prune -o -type f ! -name '*.md' ! -name 'package*.json' -print0 | tar --null -T - -cf - ) | tar -xf - -C "$a"
[ -f "$a/index.html" ] || { echo "::error::Manca index.html"; exit 1; }
