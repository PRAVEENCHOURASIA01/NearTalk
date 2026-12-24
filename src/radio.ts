import { registerPlugin, type Plugin } from "@capacitor/core";
import { b64, bytes, check, type Link } from "./protocol";
export type RadioEvent = {
  type: string;
  id: string;
  mtu: number;
  data: string;
  central: boolean;
  code: string;
};
interface RadioPlugin extends Plugin {
  drop(o: { id: string }): Promise<void>;
  start(o: { host: boolean; group: boolean; code: string }): Promise<void>;
  connect(o: { id: string }): Promise<void>;
  stop(): Promise<void>;
  write(o: { id: string; data: string }): Promise<void>;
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
export function discoveryCode() {
  return String(
    crypto.getRandomValues(new Uint32Array(1))[0] % 1000000,
  ).padStart(6, "0");
}

export function listen(
  found: (id: string, code: string) => void,
  connected: (l: Link) => void,
  error: () => void,
  hotspotEnded: () => void,
  isRoom: () => boolean,
  adapter: Pick<RadioPlugin, "addListener" | "write" | "drop" | "stop"> = radio,
) {
  const links = new Map<string, { link: Link; buffer: Assembly }>();
  // GATT accepts a single write at a time. Interleave fragments from
  // different links while retaining the order of each encrypted stream.
  let writer = Promise.resolve();
  return adapter.addListener("radio", (e: RadioEvent) => {
    if (e.type === "hotspotEnded") return hotspotEnded();
    if (e.type === "found") {
      if (/^\d{6}$/.test(e.code)) found(e.id, e.code);
      return;
    }
    const id = e.id || "";
    if (e.type === "down") {
      const old = [...links.values()];
      links.clear();
      for (const { link } of old) link.lost?.();
      error();
      return;
    }
    if (e.type === "up") {
      const group = isRoom();
      let queue = Promise.resolve(),
        pending = 0,
        queuedBytes = 0;
      const live = () => links.get(id)?.link === current;
      const current: Link = {
        kind: "Bluetooth",
        binding: group ? "room2" : "gatt1",
        initiator: e.central,
        close: () => {
          if (!live()) return;
          links.delete(id);
          if (group && !e.central) void adapter.drop({ id });
          else void adapter.stop();
        },
        drain: () => queue,
        send: (a) => {
          // Bound both the number of records and the memory used by a slow peer.
          check(
            live() &&
              (group
                ? pending < 384 && queuedBytes + a.length <= 128 * 1024
                : pending < 32),
          );
          queuedBytes += a.length;
          pending++;
          queue = queue
            .then(async () => {
              for (const p of fragments(a, Math.min(e.mtu, 512))) {
                if (!live()) return;
                const sent = writer.then(() =>
                  live() ? adapter.write({ id, data: b64(p) }) : undefined,
                );
                writer = sent.catch(() => {});
                await sent;
              }
              pending--;
              queuedBytes -= a.length;
            })
            .catch(() => {
              if (live()) {
                current.close();
                current.lost?.();
              }
            });
        },
      };
      links.set(id, { link: current, buffer: new Assembly() });
      connected(current);
      return;
    }
    const record = links.get(id);
    if (!record) return;
    const { link, buffer } = record;
    if (e.type === "data") {
      try {
        const a = buffer.add(bytes(e.data));
        if (a) link.data?.(a);
        return;
      } catch {
        /* reject this stream only */
      }
    }
    link.close();
    link.lost?.();
  });
}
export const relayRadio = registerPlugin<RadioPlugin>("NearRelay");
