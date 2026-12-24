import { registerPlugin, type Plugin } from "@capacitor/core";
import { b64, bytes, check, type Link } from "./protocol";
type Event = {
  type: string;
  id: string;
  mtu: number;
  data: string;
  central: boolean;
};
interface RadioPlugin extends Plugin {
  start(o: { host: boolean }): Promise<void>;
  connect(o: { id: string }): Promise<void>;
  stop(): Promise<void>;
  write(o: { data: string }): Promise<void>;
  hotspot(): Promise<{ ssid: string; password: string }>;
  stopHotspot(): Promise<void>;
}
export const radio = registerPlugin<RadioPlugin>("NearRadio");
export function fragments(a: Uint8Array, mtu: number) {
  check(mtu >= 20 && mtu <= 512 && a.length > 0 && a.length <= 24576);
  const parts = [];
  for (let i = 0; i < a.length; i += mtu - 2) {
    const data = a.subarray(i, i + mtu - 2),
      p = new Uint8Array(data.length + 2);
    p[0] = (i === 0 ? 1 : 0) | (i + data.length === a.length ? 2 : 0);
    p[1] = parts.length % 256;
    p.set(data, 2);
    parts.push(p);
  }
  return parts;
}
export class Assembly {
  private pos = 0;
  private index = 0;
  private buf = new Uint8Array(24576);
  add(p: Uint8Array) {
    check(
      p.length >= 3 &&
        p.length <= 512 &&
        p[0] < 4 &&
        (p[0] & 1) === Number(this.pos === 0) &&
        p[1] === this.index++ % 256,
    );
    this.buf.set(p.subarray(2), this.pos);
    this.pos += p.length - 2;
    if (p[0] & 2) {
      const a = this.buf.slice(0, this.pos);
      this.pos = this.index = 0;
      return a;
    }
  }
}
export function listen(
  found: (id: string) => void,
  connected: (l: Link) => void,
  error: () => void,
  hotspotEnded: () => void,
) {
  let link: Link | undefined,
    buffer = new Assembly();
  return radio.addListener("radio", (e: Event) => {
    if (e.type === "hotspotEnded") {
      hotspotEnded();
      return;
    }
    if (e.type === "found") {
      found(e.id);
      return;
    }
    if (e.type === "up") {
      buffer = new Assembly();
      let queue = Promise.resolve(),
        pending = 0;
      const current: Link = {
        kind: "Bluetooth",
        binding: "gatt1",
        initiator: e.central,
        close: () => {
          if (link === current) {
            link = undefined;
            void radio.stop();
          }
        },
        drain: () => queue,
        send: (a) => {
          check(link === current && pending < 32);
          pending++;
          queue = queue
            .then(async () => {
              for (const p of fragments(a, Math.min(e.mtu, 512))) {
                if (link !== current) return;
                await radio.write({ data: b64(p) });
              }
              pending--;
            })
            .catch(() => {
              if (link === current) {
                current.close();
                current.lost?.();
              }
            });
        },
      };
      link = current;
      connected(current);
      return;
    }
    if (e.type === "data" && link) {
      try {
        const a = buffer.add(bytes(e.data));
        if (a) link.data?.(a);
        return;
      } catch {
        /* reject invalid stream */
      }
    }
    if (link) {
      const last = link;
      last.close();
      last.lost?.();
    } else error();
  });
}
