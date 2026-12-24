#!/usr/bin/env bash
set -euo pipefail
if [[ -x .tools/jdk/Contents/Home/bin/java ]]; then source scripts/env.sh; fi
mode=${1:-debug}
version=$(node -p 'require("./package.json").version')
tools="$ANDROID_HOME/build-tools/35.0.0"
mkdir -p artifacts
npm run sync
if [[ $mode == release ]]; then
  : "${KEYSTORE:?Set KEYSTORE to a private keystore path}" "${KEY_ALIAS:?}" "${STORE_PASSWORD:?}" "${KEY_PASSWORD:?}"
  (cd android && ./gradlew :app:assembleRelease)
  apk="artifacts/NearTalk-$version.apk"
  "$tools/zipalign" -p -f 4 android/app/build/outputs/apk/release/app-release-unsigned.apk artifacts/aligned.apk
  "$tools/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --ks-pass env:STORE_PASSWORD --key-pass env:KEY_PASSWORD --out "$apk" artifacts/aligned.apk
else
  (cd android && ./gradlew :app:assembleDebug :app:lintDebug :app:testDebugUnitTest)
  apk="artifacts/NearTalk-$version-debug.apk"
  cp android/app/build/outputs/apk/debug/app-debug.apk "$apk"
fi
(cd artifacts && shasum -a 256 "$(basename "$apk")") > "$apk.sha256"
cert=$("$tools/apksigner" verify --print-certs "$apk" | awk '/Signer #1 certificate SHA-256 digest:/{print $NF}')
[[ -n $cert ]]
printf '{"sha256":"%s","certificate":"%s"}\n' "$(awk '{print $1}' "$apk.sha256")" "$cert" > "$apk.json"
cat "$apk.json"
