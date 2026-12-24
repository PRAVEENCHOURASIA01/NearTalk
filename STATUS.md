# NearTalk · 0.1.0 · 24 Dec 2026

Read MASTER_PROMPT.md and docs/TESTING.md. The user subsequently prioritized Bluetooth and end-to-end encryption. Native Bluetooth now handles private text, small photos and compressed recorded voice. Live audio stays on local WebRTC. No internet required. Native home prioritizes Bluetooth. No publication or accounts.

## Completed

- Shared TypeScript UI, installable cached PWA and static installation page. Android Java and iOS Swift Capacitor adapters. Foreground role selection, GATT, fragmentation, flow control, local-only hotspot on Android, QR or BLE-mediated WebRTC upgrade.
- Noise XX with mutual code confirmation, pinned reconnect, fingerprint binding, encrypted data messages and WebRTC audio. Transactional IndexedDB history and outbox with peer/state index, receipts, deduplication, file integrity checks, optional retries, media previews and call controls. Local text latency is visible in Chat options. No independent audit.
- Changed attachments to transactional byte buffers after a WebView Blob failed to survive an earlier emulator restart. New photo and voice rows survived a force-stop and both emulator reboots. The previous experimental store was not recovered. No migration from a publicly released app is needed.
- MIT license, notices, CI and manual signing workflow, QR generator and guides. Install URL and public release intentionally unset.

## Run and verify

- Node 26.15 locally. npm ci, npm run lint, npm test (8 passed), npm run build (TypeScript and Vite), npm run sync. npm run e2e passed Chromium and WebKit, including two repeated runs. LONG_CALL=1 npm run e2e passed in an earlier build. npm run proof, WEBKIT=offer npm run proof and WEBKIT=answer npm run proof passed. Placeholder-free QR generation tested separately with a nonpublic fixture.
- npm run android produced artifacts/NearTalk-0.1.0-debug.apk with .sha256 and .json signature details. Android lint, unit test and unsigned release build passed. The instrumentation asset test passed on API 36. Last packaging rebuild also timestamps incoming items on durable insertion. Two Android emulators tested the preceding build. See docs/TESTING.md for exact coverage and limits.
- Two virtual phones with Wi-Fi and mobile data off exchanged Bluetooth text, a photo and a voice note. Directional p95 receipts were 409 and 277 ms, 50 outgoing texts per side. Wi-Fi upgrade and media passed on a virtual LAN. Both emulators are stopped. The project-local JDK, Android SDK, emulator images and private debug keystore are ignored in .tools. Run source scripts/env.sh from this directory before direct SDK commands.
- artifacts/NearTalk-0.1.0-web.zip contains dist/ contents. artifacts/NearTalk-0.1.0-source.zip excludes local tools, keys and binaries produced by builds. The Xcode project is ios/App/App.xcodeproj. Swift syntax and plist checks passed.

## Next

1. Use full Xcode and a Personal Team for iPhone testing. Test every physical pair and both camera directions. Android hotspot creation returned a QR in the emulator but the client could not see the hotspot. Check real host-to-client traffic first.
2. Check long-history responsiveness, range, battery, BLE throughput, headset routing, interruption and storage pressure. Measure latency on ordinary phones. Test Android and iOS permission revocation and browser candidate restrictions. No guarantee of background delivery.
3. Before public release, obtain independent review, set owner signing secrets and check current distribution eligibility. Confirm HTTPS hosting before generating the install QR. See README.md. Nothing was uploaded.
