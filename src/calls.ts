import { microphone, release } from "./media";
import type { Wifi } from "./wifi";
import type { Session } from "./protocol";
export class Calls {
  state: "idle" | "incoming" | "calling" | "starting" | "live" = "idle";
  private stream?: MediaStream;
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  muted = false;
  constructor(
    public output: HTMLAudioElement,
    private refresh: () => void,
    private error: (msg: string) => void,
  ) {}
  private wifi?: Wifi;
  private s?: Session;
  ring(s: Session, wifi: Wifi, incoming = false) {
    if (this.state !== "idle") {
      this.end();
      return;
    }
    this.s = s;
    this.wifi = wifi;
    this.state = incoming ? "incoming" : "calling";
    this.timer = setTimeout(() => this.end(), 30000);
    if (!incoming) {
      s.send({ t: "ring" });
      this.play();
    }
    this.refresh();
  }
  play() {
    if (this.wifi?.remote) {
      this.output.srcObject = this.wifi.remote;
      void this.output.play().catch(() => {
        if (this.state === "live")
          this.error("Tap Play audio to hear the call.");
      });
    }
  }
  async join(answer: boolean) {
    const s = this.s,
      w = this.wifi,
      token = this.generation;
    if (
      !s ||
      !w ||
      (answer ? this.state !== "incoming" : this.state !== "calling")
    )
      return;
    this.state = "starting";
    this.play();
    this.refresh();
    try {
      const stream = await microphone();
      if (token !== this.generation) {
        release(stream);
        return;
      }
      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      track.onended = () => this.end();
      await w.audio.sender.replaceTrack(track);
      if (token !== this.generation) return;
      if (answer) s.send({ t: "answer" });
      clearTimeout(this.timer);
      this.state = "live";
      this.refresh();
    } catch {
      if (token === this.generation) {
        this.end();
        this.error("Allow microphone access to talk.");
      }
    }
  }
  toggle() {
    if (this.stream) {
      this.muted = !this.muted;
      this.stream.getAudioTracks()[0].enabled = !this.muted;
      this.refresh();
    }
  }
  end(notify = true) {
    this.generation++;
    clearTimeout(this.timer);
    release(this.stream);
    this.stream = undefined;
    void this.wifi?.audio.sender.replaceTrack(null).catch(() => {});
    this.output.pause();
    this.output.srcObject = null;
    const s = this.s;
    this.s = undefined;
    this.wifi = undefined;
    this.muted = false;
    this.state = "idle";
    this.refresh();
    if (notify && s && !s.closed) s.send({ t: "hang" });
  }
}
