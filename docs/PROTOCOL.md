# NearTalk 1

One chat link at a time, with a temporary second link during an upgrade. No backend or public signaling. All application messages are JSON objects encoded in UTF-8 with v=1 and a type t. The UI never sends a nickname until both confirmations. Keys, messages and QR contents should never appear in logs.

## Bluetooth

One person chooses Be visible (peripheral, Noise responder). Search nearby is the central and Noise initiator. Discovery is foreground only, times out at 60 seconds and advertises service 996292e1-5285-4f40-ba84-fdc37b1143fa without a user name. Scan rows use random local handles. Only one client can subscribe to the active pipe. Competing clients must try again. If neither sees the other, switch roles.

Characteristic 996292e2-5285-4f40-ba84-fdc37b1143fa uses writes with response from the central and subscribed notifications from the peripheral. Android serializes each write/notification through completion callbacks. iOS waits for write responses or the peripheral transmit queue to drain. The payload is capped to the platform maximum and 512 bytes, starting at 20 on Android until MTU exchange. The first byte has start (1) and end (2) bits. The next byte holds a zero-based sequence modulo 256. No interleaving. Each assembled packet is limited to 24,576 bytes. Out-of-order or oversized fragments invalidate the link. Reconnect through the chat's Reconnect action and confirm again.

## Wi-Fi

Offerer sets up one ordered reliable data channel named near and a send/receive audio transceiver. No microphone track is attached until the accepted call. Both ends wait for complete ICE gathering with an eight-second timeout. Only host candidates are accepted. iceServers is empty. Browsers can use link-local multicast DNS for .local candidates. Guest Wi-Fi, VPN settings, browser IP masking, local network permission or access point isolation can prevent connection.

Each description is UTF-8 JSON (type and sdp), raw DEFLATE, then standard base64. NT1, random eight-hex ID, zero-based index, total and fragment are separated by dots. Frames carry up to 500 characters each, with a maximum of 24 frames. The decoder uses a fixed 26,000-byte output buffer and caps SDP at 24,000 characters. Frames may repeat or arrive out of order. Paste uses whitespace-separated frames. Do not put them into a URL. The responder returns an answer by QR. Verified Bluetooth sessions can relay the same frames in signal packets. The new Noise session must match the previous peer key. The initiator of the BLE link wins simultaneous upgrade offers.

## Session

noise-handshake implements Noise XX with 25519, ChaChaPoly and BLAKE2b. The browser adapter maps sodium-universal buffer calls to libsodium-wrappers. Node tests use sodium-native. There is no plaintext chat mode. The protocol prologue includes the version, transport and either gatt1 or ordered offer/answer SHA-256 DTLS fingerprints. WebRTC additionally protects audio by DTLS-SRTP. Compare the first 40 bits of the Noise handshake hash in person. Both ends must send encrypted yes before profile or chat data. The verified local upgrade reuses consent only for an exact matching static key. Every connection has new session keys and ordered cipher states. Authentication errors close the link.

## Messages and recovery

- name sets the display label. History is keyed by base64 Noise public key, never by nickname. wav advertises local WAV decoding and compact=1 support for smaller Bluetooth attachments.
- msg carries a random UUID, kind, increasing local seq and text. Text is capped at 3,000 UTF-16 units. Acknowledgment (ack) follows the IndexedDB write. Duplicate IDs already durably received for this peer are acknowledged without another copy. Sending uses increasing sequence, with text allowed to pass files. The thread uses local insertion time with a sequence tie-breaker. There is no synchronized clock or global ordering across reconnects.
- Attachments are capped at 2,000,000 bytes. msg adds size and SHA-256 hash. go authorizes the stream. part carries byte offset i and base64 data, up to 12,288 bytes before encoding. One incoming file can be assembled at once. Bluetooth uses 384-byte chunks and waits for the native write queue after every chunk, allowing short texts and acknowledgments between chunks. Bluetooth photos are limited to 64,000 bytes. Voice notes use G.711 μ-law, 8 kHz, up to 480,000 bytes on Bluetooth. They are decoded locally to WAV. The receiver validates size, order, digest and JPEG or PCM format before persistence. cancel discards an incomplete transfer. Retry starts from the beginning. Voice is mono PCM16 WAV at 16 kHz for up to 60 seconds.
- Up to five messages in flight and five attempts per message. The initial receipt timer is 1.6 seconds for Wi-Fi text, 5 seconds for BLE text and 45 seconds for files. For Bluetooth files each completed chunk restarts the inactivity timer. The timeout doubles after each attempt. Disconnection releases timers. A verified reconnect to the original public key resumes undelivered work. Failed items require manual retry.
- ring, answer and hang signal calls on the Wi-Fi session only. Ringing times out after 30 seconds. An interruption, disconnection, hang-up or hidden app releases the microphone. Speaker selection depends on browser output support.
