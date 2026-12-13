#!/usr/bin/env python3
"""Regenerate update.json (OTA manifest) after publishing web changes.

Usage: python3 tools/make-update-manifest.py [version]
Without a version, increments the version in the existing update.json.
The installed app downloads these files from the jsDelivr mirror,
verifies each SHA-256, and serves them from the next launch.
After publishing, purge the mirror cache for update.json and changed
files: https://purge.jsdelivr.net/gh/osama-t-alosaimi/yemen-tourism-app@main/<path>
"""
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Interface + content shipped over the air. Audio sprites and the admin
# panel stay bundled/out; narration changes need a new APK.
FILES = [
    "index.html",
    "privacy.html",
    "manifest.webmanifest",
    "sw.js",
    "css/style.css",
    "js/data-store.js",
    "js/auth-config.js",
    "js/analytics.js",
    "js/auth.js",
    "js/source-badges.js",
    "js/comments.js",
    "js/governorates.js",
    "js/features.js",
    "js/visitor.js",
    "js/app.js",
    "js/pwa.js",
    "data/places.json",
    "data/governorates.json",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
    "icons/apple-touch-icon.png",
]


def main() -> None:
    manifest_path = os.path.join(ROOT, "update.json")
    if len(sys.argv) > 1:
        version = int(sys.argv[1])
    elif os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as fh:
            version = int(json.load(fh).get("version", 0)) + 1
    else:
        version = 1

    entries = []
    for rel in FILES:
        path = os.path.join(ROOT, rel)
        if not os.path.isfile(path):
            print(f"missing, skipped: {rel}", file=sys.stderr)
            continue
        with open(path, "rb") as fh:
            data = fh.read()
        entries.append({
            "path": rel,
            "sha256": hashlib.sha256(data).hexdigest(),
            "bytes": len(data),
        })

    manifest = {"version": version, "files": entries}
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    total = sum(e["bytes"] for e in entries)
    print(f"update.json version {version}: {len(entries)} files, {total} bytes")


if __name__ == "__main__":
    main()
