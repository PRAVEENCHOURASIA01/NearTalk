import Noise from "noise-handshake";
import Cipher from "noise-handshake/cipher";
import { generateKeyPair } from "noise-handshake/dh";
import { deflateSync, inflateSync } from "fflate";

const utf = new TextEncoder();
export const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a));
export const bytes = (s: string) =>
  Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export function check(value: unknown): asserts value {
  if (!value) throw Error("Invalid or unexpected data");
}
export type Packet = { t: string; [key: string]: unknown };
export interface Link {
  kind: "Bluetooth" | "Wi-Fi";
  initiator: boolean;
  binding: string;
  send: (a: Uint8Array) => void;
  close: () => void;
  drain?: () => Promise<void>;
  data?: (a: Uint8Array) => void;
  lost?: () => void;
}
export class Session {
  private noise: Noise;
  private tx?: Cipher;
  private rx?: Cipher;
  peer = "";
  code = "";
  local = false;
  remote = false;
  ready = false;
  closed = false;
  onCode = () => {};
  onReady = () => {};
  packet = (p: Packet) => {
    void p;
  };
  constructor(
    public link: Link,
    secret: Uint8Array,
    public expected = "",
  ) {
    this.noise = new Noise("XX", link.initiator, generateKeyPair(secret));
    this.noise.initialise(
      utf.encode("NearTalk/1/" + link.kind + "/" + link.binding),
    );
    link.data = (a) => {
      try {
        this.receive(a);
      } catch {
        this.close();
      }
    };
  }
  start() {
    if (this.link.initiator) this.link.send(this.noise.send());
  }
  close() {
    if (!this.closed) {
      this.closed = true;
      this.link.close();
      this.link.lost?.();
    }
  }
  private receive(a: Uint8Array) {
    check(
      !this.closed &&
        a.length > 0 &&
        a.length <= (this.link.kind === "Bluetooth" ? 24576 : 32768),
    );
    const n = this.noise;
    if (!n.complete) {
      check(a.length <= 96 && !n.recv(a).length);
      if (!n.complete) this.link.send(n.send());
      if (n.complete) {
        this.peer = b64(n.rs);
        check(!this.expected || this.expected === this.peer);
        this.code = Array.from(n.hash.slice(0, 5), (x) =>
          x.toString(16).padStart(2, "0"),
        )
          .join("")
          .toUpperCase();
        this.tx = new Cipher(n.tx);
        this.rx = new Cipher(n.rx);
        this.onCode();
      }
      return;
    }
    check(this.rx && this.rx.nonce < 0xffffffff);
    const p = JSON.parse(
      new TextDecoder("utf8", { fatal: true }).decode(this.rx.decrypt(a)),
    );
    check(p?.v === 1 && typeof p.t === "string");
    if (!this.ready) {
      check(p.t === "yes" && !this.remote);
      this.remote = true;
      this.activate();
    } else this.packet(p);
  }
  accept() {
    check(this.tx && !this.local);
    this.local = true;
    this.write({ t: "yes" });
    this.activate();
  }
  private activate() {
    if (this.local && this.remote) {
      this.ready = true;
      this.onReady();
    }
  }
  send(p: Packet) {
    check(this.ready);
    this.write(p);
  }
  private write(p: Packet) {
    check(!this.closed && this.tx && this.tx.nonce < 0xffffffff);
    try {
      this.link.send(
        this.tx.encrypt(utf.encode(JSON.stringify({ ...p, v: 1 }))),
      );
    } catch (e) {
      this.close();
      throw e;
    }
  }
}

export function encodeSignal(d: RTCSessionDescriptionInit) {
  check(d.sdp && d.sdp.length <= 24000);
  const s = b64(
    deflateSync(utf.encode(JSON.stringify({ type: d.type, sdp: d.sdp }))),
  );
  check(s.length <= 12000);
  const id = crypto.randomUUID().slice(0, 8);
  const parts = s.match(/.{1,500}/g)!;
  return parts.map((p, i) => `NT1.${id}.${i}.${parts.length}.${p}`);
}
export class Frames {
  parts = new Map<number, string>();
  total = 0;
  id = "";
  add(frame: string): RTCSessionDescriptionInit | undefined {
    const m =
      /^NT1\.([a-f0-9]{8})\.(\d{1,2})\.(\d{1,2})\.([\w+/=]{1,500})$/.exec(
        frame,
      );
    check(m);
    const [, id, i, count, part] = m;
    check(
      +count <= 24 &&
        +i < +count &&
        (!this.id || (this.id === id && this.total === +count)),
    );
    this.id = id;
    this.total = +count;
    this.parts.set(+i, part);
    if (this.parts.size !== this.total) return;
    const packed = bytes(
      Array.from({ length: this.total }, (_, k) => this.parts.get(k)).join(""),
    );
    const raw = inflateSync(packed, { out: new Uint8Array(26000) });
    check(raw.length < 26000);
    const d = JSON.parse(new TextDecoder().decode(raw));
    check(
      ["offer", "answer"].includes(d.type) &&
        typeof d.sdp === "string" &&
        d.sdp.length <= 24000,
    );
    const lines = d.sdp.split(/\r?\n/);
    const candidates = lines.filter((l: string) => /^a=candidate:/i.test(l));
    check(
      candidates.length > 0 &&
        candidates.length <= 64 &&
        candidates.every((l: string) =>
          /^a=candidate:\S+ \d+ (udp|tcp) \d+ ([a-f\d.:]+|[a-z\d-]+\.local) \d+ typ host( |$)/i.test(
            l,
          ),
        ),
    );
    check(
      lines.filter((l: string) => l.startsWith("m=")).length === 2 &&
        /^m=audio /m.test(d.sdp) &&
        /^m=application /m.test(d.sdp),
    );
    return { type: d.type, sdp: d.sdp };
  }
}
