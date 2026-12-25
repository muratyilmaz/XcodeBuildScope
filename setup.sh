#!/bin/bash
set -eu
cd "$(dirname "$0")/src-tauri"
case "$(uname -m)" in
arm64) triple=aarch64-apple-darwin ;;
x86_64) triple=x86_64-apple-darwin ;;
*) exit 1 ;;
esac
tmp=$(mktemp -d)
mkdir -p binaries
curl -fLsS --retry 2 https://github.com/MobileNativeFoundation/XCLogParser/releases/download/v0.2.50/XCLogParser-macOS-x86-64-arm64-v0.2.50.zip -o "$tmp/parser.zip"
echo "3d52374329506f170db9d2223e07c930101a57a2ffbbfbd15fbddb3d26bded47  $tmp/parser.zip" | shasum -a 256 -c -
unzip -q "$tmp/parser.zip" -d "$tmp"
install -m 755 "$(find "$tmp" -type f -name xclogparser | head -1)" "binaries/xclogparser-$triple"
