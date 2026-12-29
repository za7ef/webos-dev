#!/usr/bin/env bash
# Builds the Go engine with gomobile into the local Expo module.
#   bash engine/build.sh ios      -> modules/webos-ssh/ios/Webosdev.xcframework
#   bash engine/build.sh android  -> modules/webos-ssh/android/libs/webosdev.aar
set -euo pipefail
cd "$(dirname "$0")"
go install golang.org/x/mobile/cmd/gomobile@latest
go install golang.org/x/mobile/cmd/gobind@latest
export PATH="$(go env GOPATH)/bin:$PATH"
go get golang.org/x/mobile/bind@latest
gomobile init
case "${1:-ios}" in
  android)
    mkdir -p ../modules/webos-ssh/android/libs
    gomobile bind -target="${ANDROID_TARGETS:-android/arm64,android/arm}" -androidapi 24 -javapkg com.za7ef -ldflags="-s -w" -trimpath \
      -o ../modules/webos-ssh/android/libs/webosdev.aar .
    ls -la ../modules/webos-ssh/android/libs ;;
  ios)
    rm -rf ../modules/webos-ssh/ios/Webosdev.xcframework
    gomobile bind -target=ios -iosversion 15.1 -ldflags="-s -w" -trimpath -o ../modules/webos-ssh/ios/Webosdev.xcframework . ;;
  *) echo "usage: build.sh ios|android"; exit 1 ;;
esac
