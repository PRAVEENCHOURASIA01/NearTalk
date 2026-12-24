import { Capacitor } from "@capacitor/core";
import { check, Frames, Session, type Link, type Packet } from "./protocol";
import { Wifi } from "./wifi";
import { Room } from "./room";
import { listen, radio, relayRadio, discoveryCode } from "./radio";

const networkError =
  "Couldn’t connect. Allow local network access, join the same Wi-Fi and try again. Some browsers and guest networks block direct connections.";
const bluetoothError =
  "Bluetooth stopped. Enable Bluetooth and nearby access, switch who searches, or try Wi-Fi.";
export class Connections {
  room?: Room;
  current?: Session;
  pending?: Session;
  wifi?: Wifi;
  private deadline?: ReturnType<typeof setTimeout>;
  private searching = false;
  expected = "";
  found = (id: string, code: string) => {
    void code;
    void id;
  };
  codes = (parts: string[], answer: boolean) => {
    void parts;
    void answer;
  };
  verify = (s: Session) => {
    void s;
  };
  ready = (s: Session) => {
    void s;
  };
  message = (s: Session, p: Packet) => {
    void s;
    void p;
  };
  lost = () => {};
  hotspotEnded = () => {};
  constructor(
    private secret: Uint8Array,
    private error: (msg: string) => void,
    private name: () => string,
  ) {
    if (Capacitor.isNativePlatform())
      void listen(
        (id, code) => {
          if (this.room?.recovering) {
            if (this.searching && code === this.room.code) {
              this.searching = false;
              const room = this.room;
              void radio.connect({ id }).catch(() => room.close());
            }
          } else this.found(id, code);
        },
        (l) => {
          if (this.room) {
            clearTimeout(this.deadline);
            this.searching = false;
            this.room.attach(l);
          } else if (this.searching) this.open(l);
          else l.close();
        },
        () => {
          if (this.room?.recovering && !this.searching) return;
          if (this.room) this.room.close();
          else if (this.searching) this.fail(bluetoothError);
        },
        () => this.hotspotEnded(),
        () => !!this.room,
      );
    if (Capacitor.getPlatform() === "android")
      void listen(
        () => {},
        (link) => {
          if (this.room?.relayCode) this.room.bridge.subscriber(link);
          else link.close();
        },
        () => {
          if (this.room?.relayCode) this.stopRelay(this.room, true);
        },
        () => {},
        () => true,
        relayRadio,
      );
  }
  private stopRelay(r: Room, failed = false) {
    r.relayCode = "";
    r.relayError = failed ? "Relay unavailable on this phone." : "";
    r.bridge.clear(1, true);
    void relayRadio.stop();
    r.changed();
  }
  configure(r: Room) {
    if (r.host) return;
    let retry: ReturnType<typeof setTimeout>;
    r.reconnect = () => {
      if (document.hidden) {
        r.close();
        return;
      }
      if (Capacitor.getPlatform() === "android") this.stopRelay(r);
      retry = setTimeout(() => {
        if (this.room !== r || r.ended || document.hidden) {
          r.close();
          return;
        }
        this.searching = true;
        this.timeout(16000, bluetoothError);
        void radio
          .start({ host: false, code: r.code, group: true })
          .catch(() => r.close());
      }, 1300);
    };
    r.onEnd = () => {
      clearTimeout(retry);
      clearTimeout(this.deadline);
      if (this.searching) {
        this.searching = false;
        void radio.stop();
      }
      if (Capacitor.getPlatform() === "android") this.stopRelay(r);
    };
    if (Capacitor.getPlatform() === "android")
      r.toggleRelay = async () => {
        if (!r.relayAllowed || r.ended || r.recovering) return;
        if (r.relayCode) {
          this.stopRelay(r);
          return;
        }
        const code = discoveryCode();
        r.relayCode = code;
        r.relayError = "";
        r.changed();
        try {
          await relayRadio.start({ host: true, code, group: true });
          if (!r.relayCode || r.ended) void relayRadio.stop();
        } catch {
          this.stopRelay(r, true);
        }
      };
  }
  private timeout(ms: number, msg = networkError) {
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.fail(msg), ms);
  }
  cancel() {
    clearTimeout(this.deadline);
    const p = this.pending;
    this.pending = undefined;
    p?.close();
    if (this.current?.link.kind !== "Wi-Fi") {
      this.wifi?.close();
      this.wifi = undefined;
    }
    if (this.searching) {
      this.searching = false;
      void radio.stop();
    }
  }
  leave() {
    clearTimeout(this.deadline);
    if (this.room) {
      this.room.changed = () => {};
      this.room.close();
      this.room = undefined;
      this.searching = false;
      void radio.stop();
    }
  }
  disconnect() {
    this.leave();
    this.cancel();
    const s = this.current;
    this.current = undefined;
    s?.close();
    this.wifi?.close();
    this.wifi = undefined;
    this.lost();
  }
  private fail(msg: string) {
    if (this.room) {
      this.room.close();
      return;
    }
    this.cancel();
    this.error(msg);
  }
  async bluetooth(host: boolean, code: string, group = false) {
    this.cancel();
    this.searching = true;
    if (!host || !group) this.timeout(60000, bluetoothError);
    try {
      await radio.start({ host, code, group });
      if (host && group) this.searching = false;
    } catch {
      this.fail(bluetoothError);
    }
  }
  private open(link: Link) {
    this.searching = false;
    const via =
      this.current?.link.kind === "Bluetooth" && link.kind === "Wi-Fi"
        ? this.current
        : undefined;
    const s = (this.pending = new Session(
      link,
      this.secret,
      via?.peer || this.expected,
    ));
    this.timeout(
      60000,
      "Pairing expired or the identity changed. Verify your classmate and try again.",
    );
    link.lost = () => {
      if (this.pending === s)
        this.fail(
          "Check failed or identity changed. Nothing was shared. Pair again in person.",
        );
      if (this.current === s) {
        if (
          this.pending?.link.kind === "Wi-Fi" &&
          this.pending.peer === s.peer &&
          this.pending.local
        ) {
          this.current = undefined;
          this.lost();
        } else this.disconnect();
      }
    };
    s.onCode = () => {
      if (via) s.accept();
      else this.verify(s);
    };
    s.onReady = () => {
      if (this.pending !== s) return;
      clearTimeout(this.deadline);
      const old = this.current;
      this.current = s;
      this.pending = undefined;
      s.send({ t: "name", value: this.name() });
      old?.close();
      this.ready(s);
    };
    s.packet = (p) => {
      if (this.current !== s) return;
      if (p.t === "signal") {
        check(
          link.kind === "Bluetooth" &&
            Array.isArray(p.parts) &&
            p.parts.length <= 24 &&
            p.parts.every((x) => typeof x === "string"),
        );
        const frames = new Frames();
        const d = p.parts.map((x) => frames.add(x)).at(-1);
        check(d);
        if (d.type === "offer" && this.wifi?.initiator && link.initiator)
          return;
        void this.pair(d, true);
      } else this.message(s, p);
    };
    s.start();
  }
  async pair(d?: RTCSessionDescriptionInit, upgrade = false) {
    const answering = d?.type === "answer";
    if (!answering) {
      this.cancel();
      try {
        const w: Wifi = new Wifi(
          !d,
          (l) => this.open(l),
          () => {
            if (this.wifi !== w) return;
            if (this.current?.link.kind === "Wi-Fi") this.disconnect();
            else this.fail(networkError);
          },
        );
        this.wifi = w;
      } catch {
        this.fail(networkError);
        return;
      }
    }
    const w = this.wifi;
    if (!w) {
      this.fail("Show a new code first.");
      return;
    }
    this.timeout(upgrade ? 50000 : answering ? 25000 : 150000);
    try {
      const parts = await w.signal(d);
      if (
        !parts ||
        w !== this.wifi ||
        this.pending ||
        this.current?.link.kind === "Wi-Fi"
      )
        return;
      if (upgrade) {
        check(this.current?.link.kind === "Bluetooth");
        this.current.send({ t: "signal", parts });
      } else this.codes(parts, !!d);
    } catch {
      if (w === this.wifi) this.fail(networkError);
    }
  }
}
