#!/usr/bin/env bash
# يبني محرك SSH/SFTP المكتوب بلغة Go عبر gomobile داخل وحدة Expo المحلية.
#   bash engine/build.sh ios  -> modules/webos-ssh/ios/Webosdev.xcframework
set -euo pipefail
cd "$(dirname "$0")"
go install golang.org/x/mobile/cmd/gomobile@latest
go install golang.org/x/mobile/cmd/gobind@latest
export PATH="$(go env GOPATH)/bin:$PATH"
go get golang.org/x/mobile/bind@latest
gomobile init
rm -rf ../modules/webos-ssh/ios/Webosdev.xcframework
gomobile bind -target=ios -iosversion 15.1 -ldflags="-s -w" -trimpath -o ../modules/webos-ssh/ios/Webosdev.xcframework .
du -sh ../modules/webos-ssh/ios/Webosdev.xcframework
