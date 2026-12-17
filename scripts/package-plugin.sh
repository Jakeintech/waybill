#!/usr/bin/env bash
# Writes the plugin as a user installs it, and nothing else, to a folder:
# manifest, skills, hooks, engine, icon, license, README. The plugin
# directory scans every file it is pointed at, so the tests, docs and
# tooling of this repository stay out. Links to them become GitHub links.
#
# Usage: bash scripts/package-plugin.sh <output-dir>   (must not exist)
set -eu
cd "$(dirname "$0")/.."

out="${1:-}"
[ -n "$out" ] || { echo "usage: bash scripts/package-plugin.sh <output-dir>" >&2; exit 2; }
[ ! -e "$out" ] || { echo "package-plugin: $out already exists" >&2; exit 1; }

mkdir -p "$out/.claude-plugin" "$out/scripts"
cp .claude-plugin/plugin.json .claude-plugin/icon.png "$out/.claude-plugin/"
cp scripts/session-start.sh scripts/capture-session.sh "$out/scripts/"
cp -R bin hooks references skills .mcp.json LICENSE README.md "$out/"

blob="https://github.com/Jakeintech/waybill/blob/main"
raw="https://raw.githubusercontent.com/Jakeintech/waybill/main"
find "$out" -name '*.md' -type f | while read -r f; do
  sed -E \
    -e "s#\]\((\.\./)*(docs/|CONTRIBUTING\.md|CODE_OF_CONDUCT\.md|SECURITY\.md|CHANGELOG\.md)#](${blob}/\2#g" \
    -e "s#src=\"assets/#src=\"${raw}/assets/#g" \
    "$f" > "$f.tmp"
  mv "$f.tmp" "$f"
done
echo "packaged $(node -p "require('./.claude-plugin/plugin.json').version") to $out ($(find "$out" -type f | wc -l | tr -d ' ') files)"
