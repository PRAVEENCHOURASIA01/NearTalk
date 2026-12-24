import { b64, bytes, check, type Link, type Packet } from "./protocol";

// One extra hop. No room keys or messages are decoded in the forwarding path.
export class Bridge {
  private ports = new Map<string, Link>();
  private next = 1;
  constructor(private send: (member: number, packet: Packet) => void) {}
  private emit(member: number, port: number, data: string) {
    this.send(member, { t: "bridge", port, data });
  }
  // Local guest accepts a physical subscriber.
  subscriber(link: Link) {
    if (this.ports.size >= 2) {
      link.close();
      return;
    }
    const port = this.next++,
      key = "1." + port;
    this.ports.set(key, link);
    link.lost = () => {
      if (this.ports.delete(key)) this.emit(1, port, "");
    };
    link.data = (a) => {
      if (a.length > 8500) {
        link.close();
        link.lost?.();
        return;
      }
      this.emit(1, port, b64(a));
    };
  }
  receive(member: number, p: Packet, accept?: (link: Link) => void) {
    const { port, data } = p;
    check(
      typeof port === "number" &&
        Number.isSafeInteger(port) &&
        port > 0 &&
        typeof data === "string" &&
        data.length <= 11400,
    );
    const key = member + "." + port;
    let l = this.ports.get(key);
    if (!data) {
      this.drop(key, false);
      return;
    }
    try {
      const a = bytes(data);
      if (!accept) {
        if (l) l.send(a);
        else this.emit(member, port, "");
        return;
      }
      if (!l) {
        if (
          a.length !== 32 ||
          [...this.ports.keys()].filter((k) => k.startsWith(member + "."))
            .length >= 2
        ) {
          this.emit(member, port, "");
          return;
        }
        l = {
          kind: "Bluetooth",
          binding: "room2",
          initiator: false,
          send: (d) => this.emit(member, port, b64(d)),
          close: () => {
            if (this.ports.delete(key)) this.emit(member, port, "");
          },
        };
        this.ports.set(key, l);
        accept(l);
      }
      if (this.ports.has(key)) l.data?.(a);
    } catch {
      this.drop(key, true);
    }
  }
  private drop(key: string, signal: boolean) {
    const link = this.ports.get(key);
    if (!link) return;
    if (!signal) this.ports.delete(key);
    link.close();
    link.lost?.();
    this.ports.delete(key);
  }
  clear(member: number, signal = false) {
    for (const k of [...this.ports.keys()])
      if (k.startsWith(member + ".")) this.drop(k, signal);
  }
}
