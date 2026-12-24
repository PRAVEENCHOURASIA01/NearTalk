import QR from "qrcode";
import { release } from "./media";
import { Frames } from "./protocol";
export class Codes {
  private stream?: MediaStream;
  private timer?: ReturnType<typeof setInterval>;
  private generation = 0;
  stop() {
    this.generation++;
    release(this.stream);
    this.stream = undefined;
    clearInterval(this.timer);
  }
  show(canvas: HTMLCanvasElement, parts: string[], label: HTMLElement) {
    this.stop();
    let i = 0;
    const paint = () => {
      void QR.toCanvas(canvas, parts[i], {
        width: 700,
        margin: 4,
        errorCorrectionLevel: "M",
      });
      label.textContent =
        parts.length > 1
          ? `Frame ${i + 1} of ${parts.length} · Hold still for all frames`
          : "";
      i = (i + 1) % parts.length;
    };
    paint();
    if (parts.length > 1) this.timer = setInterval(paint, 1150);
  }
  async scan(
    video: HTMLVideoElement,
    f: Frames,
    onCode: (line: string) => void,
  ) {
    this.stop();
    const g = this.generation;
    const { default: read } = await import("jsqr");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      audio: false,
    });
    if (g !== this.generation) {
      release(stream);
      return;
    }
    this.stream = stream;
    video.srcObject = stream;
    await video.play();
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d", { willReadFrequently: true })!;
    const tick = () => {
      if (g !== this.generation) return;
      const size = Math.min(video.videoHeight, video.videoWidth);
      if (size) {
        c.width = c.height = Math.min(850, size);
        ctx.drawImage(
          video,
          (video.videoWidth - size) / 2,
          (video.videoHeight - size) / 2,
          size,
          size,
          0,
          0,
          c.width,
          c.height,
        );
        const a = ctx.getImageData(0, 0, c.width, c.height);
        const result = read(a.data, a.width, a.height, {
          inversionAttempts: "dontInvert",
        });
        if (result && f.parts.size <= 24) onCode(result.data);
      }
      if (g === this.generation) setTimeout(tick, 260);
    };
    tick();
  }
}
