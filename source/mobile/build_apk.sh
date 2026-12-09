#!/bin/bash
# Usage: build_apk.sh <keystore> <password-file>   (Ubuntu packages: aapt apksigner zipalign dalvik-exchange android-sdk-platform-23)
set -euo pipefail
cd "$(dirname "$0")"
KS=$(realpath "$1"); PW=$(realpath "$2"); JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out && mkdir -p out/classes
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d out/classes android/java/app/sundesk/solar/*.java
dalvik-exchange --dex --output=out/classes.dex out/classes
aapt package -f -M android/AndroidManifest.xml -S android/res -A web -I "$JAR" -F out/unaligned.apk
(cd out && aapt add unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 out/unaligned.apk out/aligned.apk
apksigner sign --ks "$KS" --ks-pass "file:$PW" --out out/SunDesk.apk out/aligned.apk
apksigner verify --verbose out/SunDesk.apk
# Second copy under a separate app ID (for phones where an older install blocks the main one)
aapt package -f -M android/AndroidManifest.xml --rename-manifest-package app.sundesk.solar2 -S android/res -A web -I "$JAR" -F out/fresh-unaligned.apk
(cd out && aapt add fresh-unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 out/fresh-unaligned.apk out/fresh-aligned.apk
apksigner sign --ks "$KS" --ks-pass "file:$PW" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --min-sdk-version 21 --out out/SunDesk-fresh.apk out/fresh-aligned.apk
apksigner verify out/SunDesk-fresh.apk
