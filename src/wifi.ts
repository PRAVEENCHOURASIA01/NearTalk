import { check, type Link, encodeSignal } from "./protocol";
export class Wifi {
  pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: "max-bundle" });
  channel?: RTCDataChannel;
  audio: RTCRtpTransceiver;
  closed = false;
  remote?: MediaStream;
  constructor(
    public initiator: boolean,
    public connected: (link: Link) => void,
    public fail: () => void,
  ) {
    const pc = this.pc;
    this.audio = pc.addTransceiver("audio", { direction: "sendrecv" });
    pc.ontrack = (e) => {
      this.remote = new MediaStream([e.track]);
    };
    pc.onconnectionstatechange = () => {
      if (["failed", "closed"].includes(pc.connectionState)) this.end();
      if (pc.connectionState === "disconnected")
        setTimeout(() => {
          if (pc.connectionState === "disconnected") this.end();
        }, 8000);
    };
    if (initiator) this.bind(pc.createDataChannel("near"));
    else
      pc.ondatachannel = (e) => {
        if (this.channel || e.channel.label !== "near") this.end();
        else this.bind(e.channel);
      };
  }
  private bind(c: RTCDataChannel) {
    this.channel = c;
    c.binaryType = "arraybuffer";
    c.onclose = c.onerror = () => this.end();
    const open = () => {
      if (this.closed) return;
      const pc = this.pc;
      const pins = [pc.localDescription!, pc.remoteDescription!].map((d) => {
        const fps = [
          ...d.sdp.matchAll(/^a=fingerprint:sha-256 ([\dA-F:]+)/gim),
        ].map((m) => m[1].toUpperCase());
        check(fps.length && new Set(fps).size === 1);
        return fps[0];
      });
      const link: Link = {
        kind: "Wi-Fi",
        initiator: this.initiator,
        binding: (this.initiator ? pins : pins.reverse()).join("/"),
        send: (a) => {
          check(c.readyState === "open" && c.bufferedAmount < 1024 * 1024);
          c.send(a.slice().buffer);
        },
        close: () => this.close(),
      };
      c.onmessage = (e) => {
        if (e.data instanceof ArrayBuffer) link.data?.(new Uint8Array(e.data));
        else this.end();
      };
      this.connected(link);
    };
    if (c.readyState === "open") open();
    else c.onopen = open;
  }
  async signal(remote?: RTCSessionDescriptionInit) {
    const pc = this.pc;
    if (remote) {
      check(remote.type === (this.initiator ? "answer" : "offer"));
      await pc.setRemoteDescription(remote);
      if (this.initiator) return;
      this.audio = pc.getTransceivers().find((t) => t.mid !== null)!;
      this.audio.direction = "sendrecv";
    }
    await pc.setLocalDescription(
      this.initiator ? await pc.createOffer() : await pc.createAnswer(),
    );
    if (pc.iceGatheringState !== "complete")
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(reject, 8000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            resolve();
          }
        };
      });
    check(pc.localDescription?.sdp.includes(" typ host"));
    return encodeSignal(pc.localDescription!);
  }
  end() {
    if (!this.closed) {
      this.close();
      this.fail();
    }
  }
  close() {
    this.closed = true;
    this.pc.close();
  }
}
