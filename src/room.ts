import { Bridge } from "./bridge";
import { b64, bytes, check, Session, type Link, type Packet } from "./protocol";

type Member = { id: number; name: string };
type Line = {
  from: number;
  author: string;
  channel: number;
  text: string;
  id: string;
  state: string;
  time: number;
};
type Connection = {
  session: Session;
  expires: number;
  last: number;
  budget: number;
  relayBudget: number;
};
function nameOf(value: unknown) {
  check(typeof value === "string" && value.length <= 32);
  const name = value.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  check(name);
  return name;
}
function message(p: Packet) {
  const { text, id } = p;
  check(typeof text === "string" && text.trim() && text.length <= 500);
  check(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id));
  return { text, id };
}
function numberOf(n: unknown): number {
  check(typeof n === "number" && Number.isSafeInteger(n) && n > 0);
  return n;
}

// Room numbers belong to this session only. Number 1 is always the host.
// Group messages terminate at every member, including the trusted host.
// A separate Noise session between the selected endpoints protects side chats.
export class Room {
  readonly members = new Map<number, string>();
  readonly connections = new Map<number, Connection>();
  readonly privateChats = new Map<number, Session>();
  readonly lines: Line[] = [];
  private readonly seen = new Set<string>();
  private readonly key = crypto.getRandomValues(new Uint8Array(32));
  private receipts = new Map<
    string,
    {
      from: number;
      id: string;
      total: number;
      waiting: Set<number>;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  readonly bridge = new Bridge((member, packet) => {
    const c = this.connections.get(member);
    if (c?.session.ready && !this.ended && this.members.has(member))
      this.write(c.session, packet);
  });
  private indirect = new Set<number>();
  relayAllowed = false;
  relayCode = "";
  relayError = "";
  toggleRelay?: () => void;
  onEnd = () => {};
  private next = 2;
  private pulse = 0;
  private timer: ReturnType<typeof setInterval>;
  private returning = new Map<
    string,
    { id: number; until: number; name: string }
  >();
  private missed = new Map<string, Packet>();
  private pinned = "";
  recovering = false;
  reconnect?: () => void;
  private ending = false;
  groupCode = "";
  me = 0;
  locked = false;
  ended = false;
  changed = () => {};
  constructor(
    readonly host: boolean,
    readonly code: string,
    readonly nickname: string,
  ) {
    if (host) {
      this.me = 1;
      this.members.set(1, nameOf(nickname));
    }
    this.timer = setInterval(() => this.tick(), 10000);
  }
  private tick() {
    const now = Date.now();
    this.unconfirmed((l) => now - l.time >= 15000);
    for (const [peer, v] of this.returning)
      if (now >= v.until) this.returning.delete(peer);
    const ping = now - this.pulse >= 15000;
    if (ping) this.pulse = now;
    for (const [id, c] of this.connections) {
      if (now >= c.expires) c.session.close();
      else if (this.host && this.members.has(id) && ping)
        this.write(c.session, { t: "pulse" });
    }
  }
  private unconfirmed(matches: (line: Line) => boolean) {
    let dirty = false;
    for (const line of this.lines)
      if (line.state === "Sending" && matches(line)) {
        line.state = "Unconfirmed";
        dirty = true;
      }
    if (dirty) this.changed();
  }
  async finish() {
    this.ending = true;
    if (!this.ended) {
      this.locked = true;
      const sessions = [...this.connections.values()]
        .map((c) => c.session)
        .filter((s) => s.ready);
      for (const s of sessions) this.write(s, { t: "leave" });
      await Promise.race([
        Promise.all(sessions.map((s) => s.link.drain?.())),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
    this.close();
  }
  close() {
    if (this.ended) return;
    this.ended = true;
    this.bridge.clear(1);
    this.onEnd();
    this.unconfirmed(() => true);
    clearInterval(this.timer);
    for (const receipt of this.receipts.values()) clearTimeout(receipt.timer);
    this.receipts.clear();
    for (const c of this.connections.values()) c.session.close();
    for (const s of this.privateChats.values()) s.close();
    this.members.clear();
    this.key.fill(0);
    this.returning.clear();
    this.missed.clear();
    this.changed();
  }
  private write(s: Session, p: Packet) {
    try {
      s.send(p);
    } catch {
      s.close();
    }
  }
  attach(link: Link, indirect = false) {
    if (
      this.ended ||
      this.locked ||
      this.host === link.initiator ||
      this.connections.size >= (this.host ? 14 : 1)
    ) {
      link.close();
      return;
    }
    let id = this.host ? this.next++ : 1;
    let departed = false,
      resumed = false;
    if (indirect) this.indirect.add(id);
    const s = new Session(link, this.key, this.host ? "" : this.pinned);
    // A guest receives aggregate traffic from all members over one host link.
    // Keep a tighter limit on each guest at the host.
    const burst = this.host ? 64 : 512;
    const refillMs = this.host ? 50 : 12.5;
    const c = {
      session: s,
      expires: Date.now() + 90000,
      last: Date.now(),
      budget: burst,
      relayBudget: 192,
    };
    this.connections.set(id, c);
    link.lost = () => {
      if (!this.connections.delete(id)) return;
      this.indirect.delete(id);
      this.bridge.clear(id);
      if (this.ended) return;
      if (!this.host) {
        if (
          !this.ending &&
          !departed &&
          !this.recovering &&
          this.me &&
          this.reconnect
        ) {
          this.recovering = true;
          this.relayCode = "";
          for (const chat of this.privateChats.values()) chat.close();
          this.unconfirmed(() => true);
          this.changed();
          this.reconnect();
        } else this.close();
        return;
      }
      if (
        !departed &&
        !this.locked &&
        this.members.has(id) &&
        this.returning.size < 20
      )
        this.returning.set(s.peer, {
          id,
          until: Date.now() + 60000,
          name: this.members.get(id)!,
        });
      this.privateChats.get(id)?.close();
      if (this.members.delete(id)) this.roster();
      this.changed();
    };
    s.onCode = () => {
      const prior = this.returning.get(s.peer);
      if (
        this.host &&
        prior &&
        prior.until > Date.now() &&
        !this.connections.has(prior.id)
      ) {
        this.returning.delete(s.peer);
        this.connections.delete(id);
        this.indirect.delete(id);
        id = prior.id;
        resumed = true;
        this.connections.set(id, c);
        if (indirect) this.indirect.add(id);
        s.accept();
      } else if (!this.host && this.recovering) s.accept();
      this.changed();
    };
    s.onReady = () => {
      if (!this.host) {
        this.pinned = s.peer;
        s.send({ t: "join", name: this.nickname });
      }
      this.changed();
    };
    s.packet = (p) => {
      const now = Date.now();
      // Only a first receipt for a specific outstanding delivery is free.
      // Unknown and repeated receipts consume the normal sender budget.
      const expected =
        this.host &&
        this.members.has(id) &&
        p.t === "received" &&
        this.receipts.get(numberOf(p.author) + "." + p.id)?.waiting.has(id);
      const elapsed = Math.max(0, now - c.last);
      // Two extra guest streams carry encrypted acknowledgments over this link.
      // Give them a separate allowance. Inner sessions still enforce sender limits.
      const tunnel = this.host && p.t === "bridge";
      c.relayBudget =
        Math.min(192, c.relayBudget + elapsed / 20) - (tunnel ? 1 : 0);
      c.budget =
        Math.min(burst, c.budget + elapsed / refillMs) -
        (expected || tunnel ? 0 : 1);
      check(c.budget >= 0 && c.relayBudget >= 0);
      c.last = now;
      c.expires = now + 45000;
      if (p.t === "leave") {
        departed = true;
        s.close();
        return;
      }
      if (this.host) {
        this.receiveAtHost(id, p);
        if (resumed && p.t === "join") {
          resumed = false;
          for (const [key, r] of this.receipts) {
            const record = this.missed.get(key);
            if (record && r.waiting.has(id) && this.members.has(r.from))
              this.write(s, record);
          }
        }
      } else this.receiveAtGuest(p);
    };
    s.start();
  }
  async remove(id: number) {
    const c = this.connections.get(id);
    if (!this.host || !c?.session.ready) return;
    c.session.packet = () => {};
    this.members.delete(id);
    this.bridge.clear(id);
    this.privateChats.get(id)?.close();
    this.roster();
    this.changed();
    this.write(c.session, { t: "leave" });
    await Promise.race([
      c.session.link.drain?.(),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
    c.session.close();
  }
  lock() {
    this.locked = !this.locked;
    this.returning.clear();
    if (this.locked)
      for (const [id, c] of this.connections)
        if (!this.members.has(id)) c.session.close();
    this.changed();
  }
  private roster() {
    const list = [...this.members].map(([id, name]) => ({ id, name }));
    for (const [id, c] of this.connections)
      if (this.members.has(id))
        this.write(c.session, {
          t: "roster",
          me: id,
          list,
          relay: !this.indirect.has(id),
          code: this.code,
        });
  }
  private hostSend(p: Packet) {
    const s = this.connections.get(1)?.session;
    check(!this.host && s?.ready);
    this.write(s, p);
  }
  private receiveAtHost(from: number, p: Packet) {
    if (!this.members.has(from)) {
      check(!this.locked && p.t === "join");
      this.members.set(from, nameOf(p.name));
      this.roster();
      this.changed();
      return;
    }
    switch (p.t) {
      case "bridge":
        check(!this.indirect.has(from));
        this.bridge.receive(from, p, (l) => this.attach(l, true));
        return;
      case "received": {
        const key = numberOf(p.author) + "." + p.id;
        const report = this.receipts.get(key);
        if (report?.waiting.delete(from)) {
          if (!report.waiting.size) this.report(key, true);
          else if (!report.timer)
            report.timer = setTimeout(() => this.report(key, false), 250);
        }
        return;
      }
      case "pong":
        return;
      case "say":
        this.broadcast(from, p);
        return;
      case "route":
        this.route(from, p);
        return;
      default:
        throw Error("Unknown room packet");
    }
  }
  private receiveAtGuest(p: Packet) {
    if (p.t === "roster") {
      check(Array.isArray(p.list) && p.list.length <= 15);
      const list = new Map<number, string>();
      for (const m of p.list as Member[]) {
        check(!list.has(numberOf(m.id)));
        list.set(m.id, nameOf(m.name));
      }
      const me = numberOf(p.me);
      check(
        me !== 1 &&
          (!this.me || this.me === me) &&
          list.has(1) &&
          list.get(me) === nameOf(this.nickname),
      );
      this.relayAllowed = p.relay === true;
      if (typeof p.code === "string" && /^\d{6}$/.test(p.code))
        this.groupCode = p.code;
      this.me = me;
      this.recovering = false;
      this.members.clear();
      for (const [id, name] of list) this.members.set(id, name);
      for (const [id, s] of this.privateChats) if (!list.has(id)) s.close();
      this.changed();
      return;
    }
    check(this.me);
    if (p.t === "bridge") {
      this.bridge.receive(1, p);
      return;
    }
    if (p.t === "pulse") {
      this.hostSend({ t: "pong" });
      return;
    }
    if (p.t === "count") {
      const total = numberOf(p.total),
        got = numberOf(p.got);
      check(got <= total && total <= 14);
      this.ack(0, p.id, this.summary(got, total));
      return;
    }
    const from = numberOf(p.from);
    check(this.members.has(from));
    if (p.t === "route") {
      this.receiveRoute(from, p);
      return;
    }
    check(p.t === "post");
    if (from === this.me) this.ack(0, p.id, "At host");
    else {
      this.add(from, 0, p);
      this.hostSend({ t: "received", author: from, id: p.id });
    }
  }
  private broadcast(from: number, p: Packet) {
    const { id, text } = message(p);
    const total = this.members.size - 1;
    if (!this.add(from, 0, p, from === 1 ? this.summary(0, total) : "")) return;
    const post = { t: "post", from, id, text };
    const key = from + "." + id;
    const waiting = new Set(
      [...this.members.keys()].filter((n) => n !== from && n !== 1),
    );
    if (this.receipts.size >= 128)
      this.report(this.receipts.keys().next().value!, true);
    const timer = setTimeout(() => this.report(key, false), 2500);
    this.missed.set(key, post);
    this.receipts.set(key, { from, id, total, waiting, timer });
    for (const [target, c] of this.connections)
      if (this.members.has(target)) this.write(c.session, post);
    if (!waiting.size) this.report(key, true);
  }
  private summary(got: number, total: number) {
    return "Received by " + got + " of " + total;
  }
  private report(key: string, final: boolean) {
    const r = this.receipts.get(key);
    if (!r) return;
    const got = r.total - r.waiting.size;
    clearTimeout(r.timer);
    r.timer = undefined;
    if (final) {
      this.receipts.delete(key);
      this.missed.delete(key);
    }
    if (this.ended) return;
    if (r.from === 1) this.ack(0, r.id, this.summary(got, r.total));
    else {
      const c = this.connections.get(r.from);
      if (c)
        this.write(c.session, { t: "count", id: r.id, got, total: r.total });
    }
  }
  private add(from: number, channel: number, p: Packet, state = "") {
    const { text, id } = message(p);
    const key = [from, channel, id].join(".");
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > 1024)
      this.seen.delete(this.seen.values().next().value!);
    this.lines.push({
      from,
      author: this.label(from),
      channel,
      text,
      id,
      state,
      time: Date.now(),
    });
    if (this.lines.length > 300) this.lines.shift();
    this.changed();
    return true;
  }
  private ack(channel: number, id: unknown, state: string) {
    const line = this.lines.find(
      (l) => l.channel === channel && l.id === id && l.from === this.me,
    );
    if (line) {
      line.state = state;
      this.changed();
    }
  }
  label(id: number) {
    return (
      (this.members.get(id) || "Left") + " · " + (id === 1 ? "Host" : "#" + id)
    );
  }
  send(channel: number, text: string) {
    check(!this.ended && !this.recovering && this.me && this.members.size > 1);
    const p = { t: "say", id: crypto.randomUUID(), text };
    if (channel) {
      const s = this.privateChats.get(channel);
      check(s?.ready && !s.closed && this.members.has(channel));
      this.add(this.me, channel, p, "Sending");
      this.write(s, p);
    } else if (this.host) this.broadcast(this.me, p);
    else {
      this.add(this.me, 0, p, "Sending");
      this.hostSend(p);
    }
  }

  // Never forward client-supplied author fields. Relay only the opaque
  // nested handshake or ciphertext to the designated online member.
  private route(from: number, p: Packet) {
    const to = numberOf(p.to);
    check(from !== to && typeof p.data === "string" && p.data.length <= 6000);
    if (!this.members.has(to)) return;
    if (to === 1) {
      this.receiveRoute(from, p);
      return;
    }
    const target = this.connections.get(to);
    if (target) this.write(target.session, { t: "route", from, data: p.data });
  }
  private tunnel(to: number, data: string) {
    if (this.ended || this.recovering || !this.members.has(to)) return;
    const p = { t: "route", to, data };
    if (this.host) this.route(1, p);
    else this.hostSend(p);
  }
  private receiveRoute(from: number, p: Packet) {
    check(
      from !== this.me && typeof p.data === "string" && p.data.length <= 6000,
    );
    let s = this.privateChats.get(from);
    if (p.data === "") {
      if (s) {
        this.privateChats.delete(from);
        s.close();
      }
      return;
    }
    try {
      const a = bytes(p.data);
      if (a.length === 32 && s?.link.initiator && !s.code) {
        if (this.me < from) return;
        this.privateChats.delete(from);
        s.close();
        s = undefined;
      }
      if (!s) {
        if (a.length !== 32) return;
        s = this.privateSession(from, false);
      }
      s.link.data?.(a);
    } catch {
      s?.close();
    }
  }
  privateSession(other: number, initiator = true) {
    check(
      !this.ended &&
        this.me &&
        this.members.has(other) &&
        other !== this.me &&
        !this.privateChats.has(other),
    );
    const link: Link = {
      kind: "Bluetooth",
      initiator,
      binding: "private2",
      send: (a) => this.tunnel(other, b64(a)),
      close: () => {
        if (this.privateChats.get(other) === s) {
          this.privateChats.delete(other);
          this.tunnel(other, "");
        }
      },
    };
    const s = new Session(link, this.key);
    this.privateChats.set(other, s);
    const timeout = setTimeout(() => s.close(), 90000);
    link.lost = () => {
      clearTimeout(timeout);
      this.unconfirmed((l) => l.channel === other);
      this.changed();
    };
    s.onCode = () => this.changed();
    s.onReady = () => {
      clearTimeout(timeout);
      this.changed();
    };
    s.packet = (p) => {
      if (p.t === "seen") {
        this.ack(other, p.id, "Received");
        return;
      }
      check(p.t === "say");
      this.add(other, other, p);
      s.send({ t: "seen", id: p.id });
    };
    s.start();
    this.changed();
    return s;
  }
}
