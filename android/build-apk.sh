#!/bin/bash
# Build «سياحة اليمن» Android APK from the web app in the parent folder.
# No Gradle: aapt2 + javac + d8 + zipalign + apksigner from the local SDK.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AND_DIR="$APP_DIR/android"
SDK="${ANDROID_SDK:-$HOME/workspace/android-sdk}"
JAVA_HOME="${JAVA_HOME:-$SDK/jdk17}"
BT="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-36/android.jar"
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"

cd "$AND_DIR"
# Keep already-encoded narration between rebuilds; refresh everything else.
mkdir -p build/audio-cache
cp -n assets/audio/*.m4a build/audio-cache/ 2>/dev/null || true
rm -rf assets build/classes build/dex
mkdir -p assets build/classes build/dex

# --- Web assets (admin panel and docs stay out of the visitor APK) ---
cp "$APP_DIR/index.html" "$APP_DIR/privacy.html" "$APP_DIR/update.json" "$APP_DIR/manifest.webmanifest" "$APP_DIR/sw.js" assets/
cp -r "$APP_DIR/css" "$APP_DIR/js" "$APP_DIR/data" "$APP_DIR/icons" "$APP_DIR/images" assets/
mkdir -p assets/audio
cp "$APP_DIR/audio/index.json" assets/audio/index.json

# Narration sprites re-encoded to compact AAC so all 150 landmarks keep
# their recorded voice offline without an ~85MB APK.
for f in "$APP_DIR"/audio/sprite-*.mp3; do
  base="$(basename "$f" .mp3)"
  if [ -s "build/audio-cache/$base.m4a" ]; then
    cp "build/audio-cache/$base.m4a" "assets/audio/$base.m4a"
  else
    ffmpeg -v error -y -i "$f" -vn -ac 1 -ar 22050 -c:a aac -b:a 18k \
      -movflags +faststart "assets/audio/$base.m4a"
    cp "assets/audio/$base.m4a" "build/audio-cache/$base.m4a"
  fi
done
sed -i 's/\.mp3"/.m4a"/g' assets/audio/index.json

# Asset sizes let MainActivity answer media Range requests (sprite seeking).
python3 - <<'PY'
import json, os
sizes = {}
for root, _dirs, files in os.walk("assets"):
    for name in files:
        path = os.path.join(root, name)
        sizes[os.path.relpath(path, "assets")] = os.path.getsize(path)
with open("assets/asset-sizes.json", "w") as fh:
    json.dump(sizes, fh)
PY

# --- Compile resources and link the APK shell with assets ---
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/app-unsigned.apk \
  -I "$PLATFORM" --manifest AndroidManifest.xml \
  -A assets -R build/res.zip --auto-add-overlay

# --- Compile Java and dex it ---
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$PLATFORM" \
  -d build/classes src/com/yementourism/app/*.java
"$BT/d8" --lib "$PLATFORM" --min-api 24 --output build/dex \
  build/classes/com/yementourism/app/*.class

# --- Add dex, align, sign with the project keystore ---
cd build && zip -q app-unsigned.apk -j dex/classes.dex && cd ..
"$BT/zipalign" -f 4 build/app-unsigned.apk build/app-aligned.apk
if [ ! -f yemen-tourism.keystore ]; then
  keytool -genkeypair -keystore yemen-tourism.keystore -alias yemen-tourism \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass yementourism -keypass yementourism \
    -dname "CN=Yemen Tourism, O=Yemen Tourism, C=YE"
fi
"$BT/apksigner" sign --ks yemen-tourism.keystore \
  --ks-pass pass:yementourism --key-pass pass:yementourism \
  --out build/yemen-tourism.apk build/app-aligned.apk
"$BT/apksigner" verify --verbose build/yemen-tourism.apk
"$BT/aapt" dump badging build/yemen-tourism.apk | head -5
ls -la build/yemen-tourism.apk
