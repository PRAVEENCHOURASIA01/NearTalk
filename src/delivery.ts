import { b64, bytes, check, type Packet, type Session } from "./protocol";
import { attachment, type DB, type Message, type Kind } from "./storage";
import {
  bluetoothPhoto,
  bluetoothVoice,
  expandVoice,
  validateMedia,
} from "./media";
export const CHUNK = 12288,
  LIMIT = 2_000_000;
const BLE_CHUNK = 384;
type Transfer = {
  timer?: ReturnType<typeof setTimeout>;
  blob?: Blob;
  arm: () => void;
};
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function digest(blob: Blob) {
  return b64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
  );
}
type Incoming = {
  msg: Message;
  buf: Uint8Array<ArrayBuffer>;
  pos: number;
  hash: string;
};
export class Delivery {
  private sending = new Map<string, Transfer>();
  private incoming?: Incoming;
  private running = false;
  private again = false;
  private generation = 0;
  private waiting = 0;
  private pending = Promise.resolve();
  progress = new Map<string, number>();
  session?: Session;
  voice = false;
  compact = false;
  // Numeric samples never leave this process. No logs, storage or telemetry.
  private started = new Map<string, number>();
  private receipts: number[] = [];
  get speed() {
    if (!this.receipts.length) return "Send a text to measure delivery.";
    const sorted = this.receipts.slice().sort((a, b) => a - b);
    return (
      sorted.length +
      " texts · 95% delivered within " +
      Math.ceil(sorted[Math.ceil(sorted.length * 0.95) - 1]) +
      " ms"
    );
  }
  constructor(
    public db: DB,
    public update: (message?: Message) => void,
    public error: (s: string) => void,
    public buffered: () => number = () => 0,
  ) {}
  attach(s?: Session) {
    this.generation++;
    this.started.clear();
    this.receipts = [];
    this.session = s;
    this.voice = false;
    this.compact = false;
    this.incoming = undefined;
    this.progress.clear();
    for (const t of this.sending.values()) clearTimeout(t.timer);
    this.sending.clear();
    if (s) this.pump();
  }
  async queue(
    peer: string,
    kind: Kind,
    text: string,
    blob?: Blob,
    thumb?: Blob,
  ) {
    check(
      kind === "text"
        ? text.trim() && text.length <= 3000
        : blob && blob.size <= LIMIT,
    );
    const start = performance.now(),
      generation = this.generation;
    const [file, small] = await Promise.all([
      blob?.arrayBuffer(),
      thumb?.arrayBuffer(),
    ]);
    const t = this.db.transaction(["settings", "chats"], "readwrite", {
      durability: "strict",
    });
    const settings = t.objectStore("settings");
    const seq = Number((await settings.get("seq")) || 0) + 1;
    await settings.put(String(seq), "seq");
    const msg: Message = {
      peer,
      id: crypto.randomUUID(),
      time: Date.now(),
      seq,
      mine: true,
      kind,
      text,
      blob: file,
      thumb: small,
      state: "Queued",
      tries: 0,
    };
    await t.objectStore("chats").add(msg);
    await t.done;
    if (
      generation === this.generation &&
      this.session?.peer === peer &&
      kind === "text"
    ) {
      if (this.started.size >= 100)
        this.started.delete(this.started.keys().next().value!);
      this.started.set(msg.id, start);
    }
    this.update(msg);
    this.pump();
    return msg;
  }
  async modify(
    peer: string,
    id: string,
    action: "cancel" | "retry" | "ack" | "sent" | "fail",
  ) {
    const t = this.db.transaction("chats", "readwrite");
    const m = await t.store.get([peer, id]);
    if (!m?.mine || m.state === "Delivered") return;
    if (action === "cancel") await t.store.delete([peer, id]);
    else {
      if (action === "retry") {
        m.state = "Queued";
        m.tries = 0;
      }
      if (action === "ack") m.state = "Delivered";
      if (action === "sent") {
        m.state = "Sent";
        m.tries++;
      }
      if (action === "fail") m.state = "Failed";
      await t.store.put(m);
    }
    await t.done;
    if (action !== "sent") {
      if (this.session?.peer === peer) {
        clearTimeout(this.sending.get(id)?.timer);
        this.sending.delete(id);
        this.progress.delete(id);
        if (action === "cancel") this.session.send({ t: "cancel", id });
      }
      this.pump();
    }
    const start = this.started.get(id);
    if (start !== undefined && action !== "sent") {
      this.started.delete(id);
      if (action === "ack") {
        this.receipts.push(performance.now() - start);
        if (this.receipts.length > 100) this.receipts.shift();
      }
    }
    this.update(action === "cancel" ? undefined : m);
  }
  private async pump() {
    if (this.running) {
      this.again = true;
      return;
    }
    const s = this.session,
      g = this.generation;
    if (!s) return;
    this.running = true;
    try {
      const rows = (
        await Promise.all(
          ["Queued", "Sent"].map((state) =>
            this.db.getAllFromIndex("chats", "outbox", [s.peer, state]),
          ),
        )
      ).flat();
      const eligible = rows.filter(
        (m) => m.mine && ["Sent", "Queued"].includes(m.state),
      );
      let fileBusy = eligible.some(
        (m) => m.kind !== "text" && this.sending.has(m.id),
      );
      for (const m of eligible.sort((a, b) => a.seq - b.seq)) {
        if (g !== this.generation || this.sending.size >= 5) break;
        const { id, kind, text, seq } = m;
        const blob = attachment(m);
        if (this.sending.has(id)) continue;
        if (
          kind !== "text" &&
          (fileBusy ||
            (s.link.kind === "Bluetooth" && !this.compact) ||
            (kind === "voice" && !this.voice))
        )
          continue;
        if (m.tries >= 5) {
          await this.modify(s.peer, id, "fail");
          continue;
        }
        const compact = s.link.kind === "Bluetooth";
        let wire = blob;
        let hash: string | undefined;
        try {
          if (blob && compact) {
            if (kind === "voice") wire = await bluetoothVoice(blob);
            else if (blob.size > 64000) wire = await bluetoothPhoto(blob);
          }
          hash = wire ? await digest(wire) : undefined;
        } catch {
          // A missing legacy Blob must not stop other queued messages.
          if (this.session === s) {
            const failed = {
              ...m,
              state: "Failed" as const,
              blob: undefined,
              thumb: undefined,
            };
            await this.db.put("chats", failed);
            this.update(failed);
            this.error("Attachment unavailable. Choose it again.");
          }
          continue;
        }
        if (g !== this.generation) break;
        const current = await this.db.get("chats", [s.peer, id]);
        if (!current || current.state === "Delivered" || g !== this.generation)
          continue;
        const transfer: Transfer = {
          blob: wire,
          arm: () => {
            clearTimeout(transfer.timer);
            transfer.timer = setTimeout(
              () => {
                this.sending.delete(id);
                this.progress.delete(id);
                this.pump();
              },
              (blob ? 45000 : s.link.kind === "Bluetooth" ? 5000 : 1600) *
                2 ** m.tries,
            );
          },
        };
        transfer.arm();
        this.sending.set(id, transfer);
        s.send({ t: "msg", id, kind, seq, text, size: wire?.size, hash });
        if (blob) fileBusy = true;
        await this.modify(s.peer, id, "sent");
      }
    } catch {
      if (g === this.generation) {
        this.error("Delivery interrupted. Reconnect to retry.");
        s.close();
      }
    } finally {
      this.running = false;
      if (this.again) {
        this.again = false;
        this.pump();
      }
    }
  }
  private async stream(s: Session, id: string) {
    const token = this.sending.get(id);
    if (!token || this.progress.has(id)) return;
    const blob = token.blob;
    const ble = s.link.kind === "Bluetooth";
    const chunk = ble ? BLE_CHUNK : CHUNK;
    if (!blob) return;
    const message = await this.db.get("chats", [s.peer, id]);
    if (!message || this.sending.get(id) !== token) return;
    this.progress.set(id, 0);
    const a = new Uint8Array(await blob.arrayBuffer());
    for (let i = 0; i < a.length;) {
      if (this.session !== s || this.sending.get(id) !== token) return;
      if (ble || this.buffered() < 64000) {
        const part = a.subarray(i, i + chunk);
        s.send({ t: "part", id, i, data: b64(part) });
        if (ble) {
          await s.link.drain?.();
          if (this.session !== s || this.sending.get(id) !== token) return;
          token.arm();
        }
        i += part.length;
        this.progress.set(id, i / a.length);
        if (i === a.length || i % (chunk * (ble ? 4 : 12)) === 0)
          this.update(message);
      }
      if (!ble) await new Promise((r) => setTimeout(r, 8));
    }
  }
  receive(s: Session, p: Packet) {
    if (this.waiting >= 96) {
      s.close();
      return this.pending;
    }
    this.waiting++;
    this.pending = this.pending
      .then(async () => {
        if (s === this.session) await this.handle(s, p);
      })
      .catch(() => {
        s.close();
        this.error("Transfer stopped. Check storage and reconnect.");
      })
      .finally(() => this.waiting--);
    return this.pending;
  }
  private async handle(s: Session, p: Packet) {
    if (p.t === "wav") {
      this.voice = p.audio !== false;
      this.compact = p.compact === 1;
      this.pump();
      return;
    }
    const { id, t } = p,
      peer = s.peer;
    check(typeof id === "string" && uuid.test(id));
    if (t === "ack") return this.modify(peer, id, "ack");
    if (t === "msg") {
      const { kind, text, seq, size, hash } = p;
      check(
        typeof text === "string" &&
          text.length <= 3000 &&
          typeof seq === "number" &&
          Number.isSafeInteger(seq) &&
          seq > 0,
      );
      const msg: Message = {
        peer,
        id,
        seq,
        mine: false,
        kind: kind as Kind,
        text,
        state: "Delivered",
        time: Date.now(),
        tries: 0,
      };
      const saved = await this.db.get("chats", [peer, id]);
      if (this.session !== s) return;
      if (saved) {
        check(!saved.mine);
        s.send({ t: "ack", id });
        return;
      }
      if (kind === "text") {
        check(text.trim());
        return this.save(s, msg);
      }
      check(
        (s.link.kind === "Wi-Fi" || this.compact) &&
          (kind === "voice" || kind === "photo") &&
          typeof size === "number" &&
          Number.isInteger(size) &&
          size > 44 &&
          size <=
            (s.link.kind === "Bluetooth"
              ? kind === "voice"
                ? 480000
                : 64000
              : LIMIT) &&
          typeof hash === "string" &&
          hash.length === 44,
      );
      check(!this.incoming || this.incoming.msg.id === id);
      this.incoming = { msg, pos: 0, hash, buf: new Uint8Array(size) };
      s.send({ t: "go", id });
      return;
    }
    check(s.link.kind === "Wi-Fi" || this.compact);
    if (t === "go") {
      void this.stream(s, id).catch(() => s.close());
      return;
    }
    const f = this.incoming;
    if (t === "cancel") {
      if (f?.msg.id === id) this.incoming = undefined;
      return;
    }
    check(
      t === "part" &&
        f &&
        f.msg.id === id &&
        p.i === f.pos &&
        typeof p.data === "string" &&
        p.data.length <= CHUNK * 2,
    );
    const part = bytes(p.data);
    check(
      part.length ===
        Math.min(
          s.link.kind === "Bluetooth" ? BLE_CHUNK : CHUNK,
          f.buf.length - f.pos,
        ),
    );
    f.buf.set(part, f.pos);
    f.pos += part.length;
    if (f.pos === f.buf.length) {
      let blob = new Blob([f.buf], {
        type: f.msg.kind === "photo" ? "image/jpeg" : "audio/wav",
      });
      check((await digest(blob)) === f.hash);
      if (s.link.kind === "Bluetooth" && f.msg.kind === "voice")
        blob = expandVoice(f.buf);
      f.msg.thumb = await (
        await validateMedia(blob, f.msg.kind)
      )?.arrayBuffer();
      f.msg.blob = await blob.arrayBuffer();
      if (this.session === s) {
        this.incoming = undefined;
        await this.save(s, f.msg);
      }
    }
  }
  private async save(s: Session, msg: Message) {
    msg.time = Date.now();
    const tx = this.db.transaction("chats", "readwrite", {
      durability: "strict",
    });
    await tx.store.add(msg);
    await tx.done;
    if (this.session === s) s.send({ t: "ack", id: msg.id });
    this.update(msg);
  }
}
