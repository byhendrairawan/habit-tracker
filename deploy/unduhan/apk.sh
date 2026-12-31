#!/bin/bash
# Membangun APK bertanda tangan untuk repo unduhan, lalu memeriksanya.
#   ANDROID_HOME=... ANDROID_KEYSTORE_PATH=... ANDROID_KEYSTORE_PASSWORD=... deploy/unduhan/apk.sh <versi> <tujuan.apk>
# Perlu Node 24, JDK 21, dan Android SDK (platforms;android-37.0, build-tools;36.0.0). GRADLE_ARGS opsional.
set -euo pipefail
export VERSION_NAME=$1; OUT=$(realpath -m "$2")
IFS=. read -r a b c <<< "$1"; export VERSION_CODE=$((a*10000+b*100+c))
: "${ANDROID_KEYSTORE_PATH:?}" "${ANDROID_KEYSTORE_PASSWORD:?}"
cd "$(dirname "$0")/../.."
VITE_DEFAULT_SERVER=${VITE_DEFAULT_SERVER:-https://habit-tracker-sync.vercel.app} npm run build -w @habit/client
find apps/client/dist -name '*.map' -delete
(cd apps/client && npx cap sync android)
cd apps/client/android
bash ./gradlew assembleDebug --console=plain ${GRADLE_ARGS:-}
node ../../../e2e/android-health.mjs
F=app/build/outputs/apk/debug/app-debug.apk
T=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
CERT=$("$T/apksigner" verify --print-certs "$F")
grep -i 26fef78260d23c1db19a1db22b0f3be451a91d2ec8925a458c8092abafc25e8c <<< "$CERT"
if unzip -l "$F" | grep '\.map$'; then echo "Peta sumber ikut di APK"; exit 1; fi
cp "$F" "$OUT"
