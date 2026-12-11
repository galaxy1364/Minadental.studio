# Platform parity

Engineering baseline: 2026-12-09 · GATE 000 / Continuation 012 · draft governance baseline, not a release certificate.

PWA/web is currently source build target. No Android/iOS native project or signed APK/IPA verified in initial tree. Historical manifests and .mobileconfig web shortcuts are not native packages. Do not claim native signing based on metadata or self-signed placeholder. Baseline device IDs historically observed ir.minadental.app / ir.minadental.ios; validate before creating native projects. Real device matrix: iPhone Safari/installed PWA + signed iOS build, Android Chrome/installed PWA + signed APK, desktop Chromium/WebKit, emulator separately. Test touch/back, camera/voice/printing/share, storage, offline, RTL/dark and accessibility. No physical device results yet.
