#!/bin/bash
# Build signed Android App Bundle (.aab) for Google Play.
# Run build-apk.sh first (refreshes assets/ and dex). Same keystore as APK.
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AND_DIR="$APP_DIR/android"
SDK="${ANDROID_SDK:-$HOME/workspace/android-sdk}"
JAVA_HOME="${JAVA_HOME:-$SDK/jdk17}"
BT="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-36/android.jar"
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"

cd "$AND_DIR"
rm -rf build/aab && mkdir -p build/aab/module/manifest build/aab/module/dex

# Proto-format link so bundletool can read the manifest/resources.
"$BT/aapt2" compile --dir res -o build/aab/res.zip
"$BT/aapt2" link --proto-format -o build/aab/base-proto.apk \
  -I "$PLATFORM" --manifest AndroidManifest.xml \
  -A assets -R build/aab/res.zip --auto-add-overlay

cd build/aab
unzip -q base-proto.apk -d proto
cp proto/AndroidManifest.xml module/manifest/AndroidManifest.xml
cp proto/resources.pb module/resources.pb
cp -r proto/res module/res
cp -r proto/assets module/assets
cp ../dex/classes.dex module/dex/classes.dex
cd module && zip -qr ../base.zip . && cd ..

java -jar "$SDK/tools/bundletool.jar" build-bundle \
  --modules=base.zip --output=yemen-tourism-unsigned.aab --overwrite

# AAB signing uses jarsigner with the project keystore.
cp yemen-tourism-unsigned.aab yemen-tourism.aab
jarsigner -keystore "$AND_DIR/yemen-tourism.keystore" \
  -storepass yementourism -keypass yementourism \
  yemen-tourism.aab yemen-tourism
jarsigner -verify yemen-tourism.aab
ls -la yemen-tourism.aab
