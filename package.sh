#!/bin/sh
# Builds the zip to upload to the Chrome Web Store.
set -e
cd "$(dirname "$0")"
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' extension/manifest.json)
mkdir -p dist
out="dist/firecast-extension-$version.zip"
rm -f "$out"
(cd extension && zip -qr "../$out" . -x '.*' -x '*/.*')
echo "Built $out"
