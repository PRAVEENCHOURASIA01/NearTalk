# NearTalk

**[Download NearTalk](https://praveenchourasia01.github.io/NearTalk/)** · [Signed Android APK](https://github.com/PRAVEENCHOURASIA01/NearTalk/releases/download/v0.3.0/NearTalk-0.3.0.apk) · [Open web app](https://praveenchourasia01.github.io/NearTalk/app/) · [Install QR](https://praveenchourasia01.github.io/NearTalk/install.png)

A nearby messenger for private chats and live Bluetooth text groups. Use Bluetooth for end-to-end encrypted texts, compact photos and voice notes on the native apps. Turn off Wi-Fi and mobile data if you want to check. For live calls or larger photos, upgrade to local Wi-Fi. A hotspot creates a local network even without internet when the phone supports it. Web users start on shared Wi-Fi. No account, cloud server or phone number is needed.

**Experimental 0.3.0.** Android emulators and desktop browsers have exchanged real messages. No physical phone combination has passed yet. Start with [test results and the phone checklist](docs/TESTING.md). Keep both apps open. Range and delivery depend on the devices and network. Do not depend on this for emergencies.

**[Watch the 30-second film](https://praveenchourasia01.github.io/NearTalk/#film)** · [1080p MP4](https://github.com/PRAVEENCHOURASIA01/NearTalk/releases/download/v0.3.0/NearTalk-30s.mp4) · [How we made it](campaign/README.md)

<img src="docs/screens/home.png" alt="NearTalk home" width="205"> <img src="docs/screens/group.png" alt="Group chat" width="205"> <img src="docs/screens/private.png" alt="Verified private chat" width="205">

## Bluetooth groups

Use the same **0.3.0** native app on every phone. Older Bluetooth discovery and the Wi-Fi web app cannot join. Install and test before going offline.

1. One person taps **Start group → Start hosting**. Others tap **Join group → Find groups** and select the six-digit number on that phone. The number is public. Compare the separate ten-character code in person with each guest. Approve only the matching request.
2. **Message everyone** sends live text to all currently connected members. Check **Received by** for the number of other apps that acknowledged the message. It does not show who read it. Use **Members** to check names and member numbers, lock admission or remove a guest.
3. For a private text, tap **Members** and select the person. On their phone they select you. Compare the new code with each other. Confirm on both screens and check the **Private** heading before typing. Back returns to the group. A disconnected private chat cannot send to everyone.
4. A directly connected Android guest can choose **Members → Extend range**. Up to two guests can choose that relay number in **Join group**. Compare the codes with the original host, even when using a relay. Keep both the relay and host foregrounded. This experimental option uses extra power. Use **Stop relay** to end forwarding.
5. A guest that loses its link tries once to return to the same verified host. Unlocked hosts can recognize the returning session for up to a minute. Only outstanding group texts addressed to that guest while it was connected are eligible for retry. Messages sent during an absence are excluded. If you see **Unconfirmed**, check who is present before sending again. Verify private side chats again after disconnection.
6. A group supports at most 15 people including the host and relays. Actual radios may support fewer. Stay within Bluetooth range of your chosen host or relay. If the host leaves, start another group. No automatic host replacement or network-wide flooding.

The host is a trusted participant who can read and redistribute all group texts and controls membership and sender labels. Private texts use an additional end-to-end encrypted connection between the selected members. The host still sees routing information. Group activity can be detected nearby. Live room messages and in-room private chats stay in memory for this visit. Other people can keep copies. Use the separate one-to-one mode for saved history, photos and voice notes.

<img src="docs/screens/relay.png" alt="Optional relay" width="210"> <img src="docs/screens/members.png" alt="Member selection and host controls" width="210">

## First one-to-one conversation

1. Install on both phones before leaving coverage. For two Android phones, download the [same signed preview](https://github.com/PRAVEENCHOURASIA01/NearTalk/releases/tag/v0.3.0) on both. For iPhone use the installed web app on HTTPS or build in Xcode.
2. Set nicknames and tap **Find someone**. With two native apps, turn Bluetooth on. One person chooses **Use Bluetooth → Be visible** and the other chooses **Use Bluetooth → Search nearby**. Choose the six-digit number shown on the other phone. Read all ten characters aloud and confirm on both phones only if they match. Try sending a text and look for **Delivered**.
3. On Bluetooth, use the photo or microphone button directly. Photos are reduced to 640 pixels or smaller. Short notes transfer more quickly than long ones. For calls and faster file transfers, join the same local Wi-Fi. Alternatively use **Start a hotspot** on a supported Android device under **Wi-Fi for calls & web phones** or in chat options. The other person scans **Join Wi-Fi** with the phone's regular camera and stays connected even if the network has no internet. In a Bluetooth chat tap Call and choose **Connect over Wi-Fi** on one phone. A verified upgrade needs no new scan. Stop the hotspot from chat options or home when finished.
4. With a web app, start on the same Wi-Fi. In a native app first expand **Wi-Fi for calls & web phones**. On one phone choose **Show code**. On the other use **Scan code → Open camera**. Hold still through all frames. On the first phone use **Scan reply**. Compare and confirm on both. If the camera is unavailable, use **Copy instead** and **Paste instead** locally for both directions. Never post the codes.
5. Open a recent chat to queue text while disconnected. Reconnect from that chat to check the saved identity and resume. Use chat options to disconnect or delete local history. The other person keeps their copy.

If Wi-Fi pairing times out, check local network access, stay on the same network and try a different non-isolating hotspot. Browser address filtering, VPNs and multicast restrictions can prevent pairing. If Bluetooth discovery fails, enable nearby-device access, switch search roles or use Wi-Fi. The app never requests a microphone just to expose network addresses.

## Develop locally

Use Node 24+ and npm. The lockfile pins dependencies. For a fresh checkout run the following commands.

```sh
npm ci
npx playwright install chromium webkit
npm run lint
npm test
npm run build
npm run e2e
npm run proof
```

- Run `npm run dev` for the local UI. Use `npx vite preview` after building to try production caching on localhost. Phone camera and offline installation need HTTPS. An HTTP LAN address is insufficient.
- `npm run build` type-checks and writes the PWA and static install page to `dist/`. `npm run sync` also copies the bundle and updates both Capacitor projects.
- Run `LONG_CALL=1 npm run e2e` for the two-minute audio test. Run `WEBKIT=offer npm run proof` and `WEBKIT=answer npm run proof` for cross-engine tests. These proofs grant simulated browser permissions and block page network requests after loading.
- The shared TypeScript code in `src/` separates Noise sessions and framing, GATT transport, WebRTC, delivery, database, recording, calls and UI. Android uses a Java Capacitor plugin. iOS uses Swift and Core Bluetooth. IndexedDB provides the local transactional store in both native WebViews and on the web. See [protocol notes](docs/PROTOCOL.md), [security](SECURITY.md), [third-party notices](public/NOTICES.txt) and [contributing](CONTRIBUTING.md).

## Android installation

For a local test APK, set JAVA_HOME to JDK 21 and ANDROID_HOME to the SDK with platform 36, platform-tools and build-tools 35.0.0. On the original development Mac, scripts/android.sh detects the project-local toolchain. Run `npm run android`. The script verifies the signature, writes `artifacts/NearTalk-0.3.0-debug.apk` and creates adjacent checksum and certificate JSON files. Test builds are for trusted testers only.

Transfer the original APK using USB or the existing nearby file-sharing tool in Files. Compare the checksum and signing certificate with the trusted build output. On a Mac use `shasum -a 256 FILE.apk` and the SDK tool `apksigner verify --print-certs FILE.apk`. Open the file. On Android 8+ allow that specific file manager or browser as an installation source if prompted, then turn that approval off. Leave device protections on. Open a newer APK signed with the same key to update. Switching keys normally requires uninstalling and loses local history. See [Android distribution guidance](https://developer.android.com/distribute/marketing-tools/alternative-distribution).

**Distribution eligibility.** Android's developer verification rollout began September 30, 2026 in Brazil, Indonesia, Singapore and Thailand on certified devices, with expansion planned for 2027. Check [current verification rules](https://developer.android.com/developer-verification) before distribution. The [free limited distribution account](https://developer.android.com/developer-verification/guides/limited-distribution) supports up to 50 explicitly authorized devices through the console invitation and consent process. A public APK link or install QR alone cannot authorize devices under that program. Where installation is blocked use the web app.

## iPhone installation

Open the HTTPS install page in Safari. Open the web app, tap Share → Add to Home Screen, enable Open as Web App and tap Add. Launch from the new icon once online and wait for **Ready offline**. Install separately on each phone. History and cache can be isolated from Safari and can be evicted. If files go missing, reopen online and tap the status to repair the cache. See [Apple's Home Screen guide](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26) and [Safari Bluetooth limitations](https://caniuse.com/web-bluetooth).

For native testing install full Xcode with iOS SDK and run `npm ci && npm run sync`. Open `ios/App/App.xcodeproj`, resolve Swift packages, choose the App target and select your Personal Team under Signing & Capabilities. Set a unique bundle identifier if needed. Connect your iPhone, follow Apple's device trust and developer mode prompts, select the phone, then Run. Rebuild and reinstall when the free personal provisioning profile expires after seven days. See [personal testing limits](https://developer.apple.com/help/account/basics/about-your-developer-account/) and [eligible school fee waivers](https://developer.apple.com/help/account/membership/fee-waivers/). There is no universal free native download.

## Hosting and release

The public download page is at [praveenchourasia01.github.io/NearTalk](https://praveenchourasia01.github.io/NearTalk/). The site source lives in [website/](website/). The installable app is served under its own `app/` scope. GitHub only distributes the software.

### Updating the GitHub Pages site

1. Update `website/release.json` with the published APK version, size, SHA-256 and signing certificate digest. Build locally with `npm run build && node website/build.mjs`. The static output goes to `.pages/`.
2. Push the changes and run **Actions → Publish download site → Run workflow** on main. This verifies the public APK checksum before deploying. The workflow generates printable [SVG](https://praveenchourasia01.github.io/NearTalk/install.svg) and [PNG](https://praveenchourasia01.github.io/NearTalk/install.png) codes for the public landing page. To fork the site, change both URLs in website/build.mjs, the display URL in website/index.html and the release check in .github/workflows/pages.yml.
3. Keep the Android release signing key private and backed up. The signed preview and local debug APK have different signatures. Switching between them usually requires deleting local data.

### Alternative hosting and Android releases

1. Build and serve the **contents** of `dist/` from a stable HTTPS directory, for example via GitHub Pages. Keep relative paths. The app is at that directory's root and the install page at `install/`. Test both URLs first. No messaging API is hosted there.
2. Set INSTALL_URL to the real public address of the install directory including the trailing slash. Run `npm run qr -- "$INSTALL_URL"` and `npm run build`. Re-upload the contents. Printable public codes are `dist/install/install.svg` and `dist/install/install.png`. The page prints the short address below the QR. The generator checks syntax only. Verify the destination on both platforms before printing.
3. For a public Android release, update versionName and increment versionCode in android/app/build.gradle, update the npm version and Xcode marketing version. Use an owner-controlled keystore outside the repository. Supply KEYSTORE, KEY_ALIAS, STORE_PASSWORD and KEY_PASSWORD to a trusted local environment and run `npm run release`. Keep passwords out of shell history. A manual GitHub Actions alternative is in `.github/workflows/sign.yml`. Set the four ANDROID_* secrets referenced there in a protected android-release environment. Only trigger it on reviewed commits. It produces artifacts and does not publish.
4. Verify the signature and checksums. Manually attach the signed APK and its .sha256 and .json files to the matching GitHub Release, for example v0.3.0 with NearTalk-0.3.0.apk. Only after the release is accessible, set GITHUB_REPO to the owner/repository and APK_RELEASE to the signed APK's JSON path, then rerun the QR and build steps. Omit APK_RELEASE for web-only distribution.

Original code is under the [MIT license](LICENSE). The [Android local hotspot API](https://developer.android.com/develop/connectivity/wifi/localonlyhotspot), [WebRTC configuration](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/RTCPeerConnection) and [data channel documentation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels) describe platform behavior. See STATUS.md for actual evidence.
