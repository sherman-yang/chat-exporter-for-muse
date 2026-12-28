#!/usr/bin/env bash
# Packs the extension into the ZIP file for the Chrome Web Store.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd -P)"
version="$(sed -n 's/^ *"version": "\([^"]*\)".*/\1/p' "$root/extension/manifest.json")"
[ -n "$version" ] || { printf 'No version found in manifest.json\n' >&2; exit 1; }
file="$root/dist/chat-exporter-for-muse-$version.zip"
mkdir -p "$root/dist"
rm -f "$file"
# The license goes with every copy. manifest.json has to be at the top of the ZIP file.
(cd "$root/extension" && zip -q -X -D -r "$file" . -x '.*' '*/.*')
(cd "$root" && zip -q -X "$file" LICENSE)
printf '%s\n' "$file"
