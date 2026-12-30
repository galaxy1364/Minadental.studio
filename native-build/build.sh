#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
platform=${1:?platform}
test "$(node -p "require('./identity.json').target")" = "$platform"
id=$(node -p "require('./identity.json').appId")
build=$(node -p "require('./identity.json').build")
version=$(node -p "require('./identity.json').version")
mkdir output
case "$platform" in
  android)
    (cd android && ./gradlew --no-daemon :app:assembleDebug)
    apk=android/app/build/outputs/apk/debug/app-debug.apk
    tools="$ANDROID_HOME/build-tools/36.0.0"
    "$tools/apksigner" verify --verbose "$apk"
    "$tools/aapt" dump badging "$apk" > badging.txt
    grep -F "package: name='$id' versionCode='$build' versionName='$version'" badging.txt
    unzip -p "$apk" assets/public/index.html | cmp - ../dist/index.html
    cp "$apk" "output/MinaDental-QA-$build-debug.apk"
    ;;
  ios)
    xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
      -destination 'generic/platform=iOS Simulator' -derivedDataPath "$PWD/Derived" \
      CODE_SIGNING_ALLOWED=NO build
    app=Derived/Build/Products/Debug-iphonesimulator/App.app
    test -s "$app/App"
    test "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" = "$id"
    test "$(plutil -extract CFBundleVersion raw "$app/Info.plist")" = "$build"
    test "$(plutil -extract CFBundleShortVersionString raw "$app/Info.plist")" = "$version"
    cmp "$app/public/index.html" ../dist/index.html
    ditto -c -k --keepParent "$app" "output/MinaDental-QA-$build-simulator.zip"
    ;;
  *) exit 2 ;;
esac
cp identity.json output/
printf '%s\n' "$GITHUB_SHA" > output/workflow-ref.txt
git rev-parse HEAD > output/source.txt
(cd output && shasum -a 256 * > ../SHA256SUMS)
mv SHA256SUMS output/
