#!/bin/sh
# Requires librsvg and macOS iconutil.
set -eu
cd "$(dirname "$0")"
out=src-tauri/icons
mkdir -p "$out"
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/LogicFilter.iconset/*.png; rmdir "$tmp/LogicFilter.iconset" "$tmp"' EXIT
setdir=$tmp/LogicFilter.iconset
mkdir "$setdir"
for n in 16 32 128 256 512; do
  rsvg-convert -w "$n" ui/icon.svg -o "$setdir/icon_${n}x${n}.png"
  rsvg-convert -w "$((2*n))" ui/icon.svg -o "$setdir/icon_${n}x${n}@2x.png"
done
iconutil -c icns "$setdir" -o "$out/icon.icns"
for name in 32x32 128x128 128x128@2x; do
  cp "$setdir/icon_$name.png" "$out/$name.png"
done
cp "$setdir/icon_512x512.png" "$out/icon.png"
