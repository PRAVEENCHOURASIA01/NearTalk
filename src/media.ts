import * as mulaw from "alawmulaw/lib/mulaw.js";
import { check } from "./protocol";

export async function picture(file: Blob, max = 1440) {
  check(file.size <= 15_000_000);
  // Android's system picker may omit the MIME type or provide a content URI.
  // Decode from a bounded copy and select a decoder from the file signature.
  const data = await file.arrayBuffer();
  check(data.byteLength > 12 && data.byteLength <= 15_000_000);
  const head = new Uint8Array(data, 0, 12);
  const tag = String.fromCharCode(...head);
  const mime =
    head[0] === 255 && head[1] === 216
      ? "image/jpeg"
      : head[0] === 137 && tag.slice(1, 4) === "PNG"
        ? "image/png"
        : tag.startsWith("RIFF") && tag.endsWith("WEBP")
          ? "image/webp"
          : tag.slice(4, 8) === "ftyp" &&
              /heic|heif|avif|mif1/.test(tag.slice(8))
            ? tag.endsWith("avif")
              ? "image/avif"
              : "image/heic"
            : "";
  check(mime);
  const blob = new Blob([data], { type: mime });
  let image: ImageBitmap | HTMLImageElement;
  let url = "";
  try {
    image = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    image = new Image();
    image.src = url = URL.createObjectURL(blob);
    try {
      await image.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/jpeg", 0.79),
    );
    check(jpg.size <= 2_000_000);
    return jpg;
  } finally {
    if ("close" in image) image.close();
  }
}
export function wav(pcm: Int16Array) {
  const a = new ArrayBuffer(44 + pcm.byteLength);
  const v = new DataView(a);
  const mark = (i: number, s: string) =>
    new Uint8Array(a, i, s.length).set(new TextEncoder().encode(s));
  mark(0, "RIFF");
  mark(8, "WAVEfmt ");
  mark(36, "data");
  v.setUint32(4, a.byteLength - 8, true);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  v.setUint32(40, pcm.byteLength, true);
  new Int16Array(a, 44).set(pcm);
  return new Blob([a], { type: "audio/wav" });
}
export async function validateMedia(b: Blob, kind: string) {
  const data = new Uint8Array(await b.arrayBuffer());
  if (kind === "voice") {
    check(data.length > 44 && data.length <= 1920044 && !(data.length % 2));
    const header = new Uint8Array(
      await wav(new Int16Array((data.length - 44) / 2))
        .slice(0, 44)
        .arrayBuffer(),
    );
    check(header.every((x, i) => data[i] === x));
    return;
  }
  check(data[0] === 255 && data[1] === 216);
  // Only accept baseline JPEG at the size produced by our canvas encoder.
  let i = 2;
  for (; i + 9 < data.length;) {
    check(data[i] === 255);
    if (data[i + 1] === 192) break;
    check([224, 225, 226, 219, 196, 254].includes(data[i + 1]));
    i += 2 + 256 * data[i + 2] + data[i + 3];
  }
  check(
    i + 9 < data.length &&
      256 * data[i + 5] + data[i + 6] <= 1440 &&
      256 * data[i + 7] + data[i + 8] <= 1440,
  );
  return picture(b, 320);
}
export const microphone = () =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
export const release = (s?: MediaStream) =>
  s?.getTracks().forEach((t) => t.stop());
export class Recorder {
  stream?: MediaStream;
  ctx?: AudioContext;
  pcm = new Int16Array(960000);
  count = 0;
  closed = false;
  async start(done: () => void) {
    const ctx = (this.ctx = new AudioContext());
    await ctx.resume();
    await ctx.audioWorklet.addModule("./capture.js");
    if (this.closed) return;
    const stream = await microphone();
    if (this.closed) {
      release(stream);
      return;
    }
    this.stream = stream;
    const node = new AudioWorkletNode(ctx, "capture");
    node.port.onmessage = (e) => {
      if (this.closed) return;
      const part = (e.data as Int16Array).subarray(
        0,
        this.pcm.length - this.count,
      );
      this.pcm.set(part, this.count);
      this.count += part.length;
      if (this.count === this.pcm.length) done();
    };
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    stream.getAudioTracks()[0].onended = done;
  }
  stop() {
    this.closed = true;
    release(this.stream);
    void this.ctx?.close();
    return wav(this.pcm.subarray(0, this.count));
  }
}

// G.711 μ-law at 8 kHz reduces a voice note to 8 KB/s on Bluetooth.
// Store playable PCM WAV at either end so playback is transport-independent.
export async function bluetoothVoice(voice: Blob) {
  const pcm = new Int16Array(await voice.slice(44).arrayBuffer());
  const samples = new Int16Array(Math.floor(pcm.length / 2));
  for (let i = 0; i < samples.length; i++)
    samples[i] = (pcm[2 * i] + pcm[2 * i + 1]) / 2;
  return new Blob([Uint8Array.from(mulaw.encode(samples))]);
}
export function expandVoice(data: Uint8Array) {
  check(data.length > 0 && data.length <= 480000);
  const decoded = mulaw.decode(data);
  const pcm = new Int16Array(decoded.length * 2);
  for (let i = 0; i < decoded.length; i++)
    pcm[2 * i] = pcm[2 * i + 1] = decoded[i];
  return wav(pcm);
}
export async function bluetoothPhoto(image: Blob) {
  for (const edge of [640, 480, 320, 200]) {
    const jpg = await picture(image, edge);
    if (jpg.size <= 64000) return jpg;
  }
  throw Error("Image too large");
}
