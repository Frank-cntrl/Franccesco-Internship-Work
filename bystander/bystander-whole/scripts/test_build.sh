#!/bin/bash
cd "$(dirname "$0")"
./gradlew assembleDebug --no-daemon --console=plain
