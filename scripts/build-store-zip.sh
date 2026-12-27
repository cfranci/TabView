#!/bin/bash
# Build the Chrome Web Store upload zip from the committed files only.
# Usage: scripts/build-store-zip.sh   ->  build/TabView-<version>-store.zip
set -euo pipefail
cd "$(dirname "$0")/.."
FILES=(manifest.json background.js manager.html manager.css manager-dnd.js manager.js manager-settings.js manager-actions.js manager-sessions.js manager-ai.js manager-organize.js manager-init.js organize.js icon128.png)
VERSION=$(python3 -c 'import json;print(json.load(open("manifest.json"))["version"])')
if [ -n "$(git status --porcelain -- "${FILES[@]}")" ]; then
  echo "Uncommitted changes in extension files; commit first so the zip matches git." >&2; exit 1
fi
OUT="build/TabView-${VERSION}-store.zip"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p build
for f in "${FILES[@]}"; do git show "HEAD:$f" > "$STAGE/$f"; done
rm -f "$OUT"
(cd "$STAGE" && zip -q -X -9 "$OLDPWD/$OUT" "${FILES[@]}")
# Sanity checks: no dev/native files, manifest only lists what the policy allows.
python3 - "$OUT" <<'PY'
import sys, zipfile, json
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
bad = [n for n in names if n.startswith(("tests/", "swipe-helper/", "build/", ".git")) or n.endswith((".py", ".sh", ".command", ".bat", ".swift"))]
assert not bad, f"unexpected files in zip: {bad}"
m = json.loads(z.read("manifest.json"))
banned = {"nativeMessaging", "contextMenus"}
assert not banned & set(m["permissions"]), "banned permission present"
assert not any("raw.githubusercontent" in h for h in m.get("host_permissions", [])), "update-check host present"
print("OK", sys.argv[1], f"v{m['version']}", f"{len(names)} files")
print("permissions:", ", ".join(m["permissions"]))
print("hosts:", ", ".join(m["host_permissions"]), "| optional:", ", ".join(m.get("optional_host_permissions", [])))
PY
