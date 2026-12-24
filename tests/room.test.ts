import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { type Link, type Packet } from "../src/protocol";
import { Assembly, fragments } from "../src/radio";
import { Room } from "../src/room";

function create(t: TestContext, host = false, name = "Clover") {
  const room = new Room(host, "123456", name);
  t.after(() => room.close());
  return room;
}
async function connect(host: Room, guest: Room, verify = true) {
  let closed = false;
  const a = new Assembly(),
    b = new Assembly();
  function link(initiator: boolean): Link {
    return {
      kind: "Bluetooth",
      binding: "room2",
      initiator,
      send(data) {
        const target = initiator ? left : right,
          assembly = initiator ? a : b;
        queueMicrotask(() => {
          if (closed) return;
          for (const part of fragments(data, 20)) {
            const m = assembly.add(part);
            if (m) target.data?.(m);
          }
        });
      },
      close() {
        if (closed) return;
        closed = true;
        queueMicrotask(() => {
          left.lost?.();
          right.lost?.();
        });
      },
    };
  }
  const left = link(false),
    right = link(true);
  host.attach(left);
  guest.attach(right);
  await flush();
  if (!verify) return;
  const s = guest.connections.get(1)!.session;
  const other = [...host.connections.values()].find(
    (c) => c.session.code === s.code,
  )?.session;
  assert.ok(s.code && other);
  s.accept();
  assert.equal(guest.me, 0);
  other.accept();
  await flush();
  assert.ok(guest.me);
}
test("15 phones, matching names, live group fanout, host can't read private text, capacity and loss", async (t) => {
  const host = create(t, true);
  const guests = Array.from({ length: 14 }, () => create(t));
  for (const g of guests) await connect(host, g);
  const [a, b, ...others] = guests;
  for (const r of [host, ...guests]) assert.equal(r.members.size, 15);
  assert.notEqual(host.label(a.me), host.label(b.me));
  const extra = create(t);
  await connect(host, extra, false);
  assert.equal(extra.ended, true);
  a.send(0, "Hello everyone 🙌");
  await flush();
  assert.equal(a.lines[0].state, "Received by 14 of 14");
  for (const r of [host, ...guests])
    assert.equal(r.lines[0].text, "Hello everyone 🙌");
  const observed: Packet[] = [];
  const relay = host.connections.get(a.me)!.session;
  const original = relay.packet;
  relay.packet = (p) => {
    observed.push(p);
    original(p);
  };
  const sa = a.privateSession(b.me);
  await flush();
  const sb = b.privateChats.get(a.me)!;
  assert.ok(sa.code && sa.code === sb.code);
  sa.accept();
  assert.throws(() => a.send(b.me, "too early"));
  sb.accept();
  await flush();
  a.send(b.me, "only you");
  await flush();
  assert.equal(b.lines.at(-1)?.text, "only you");
  assert.equal(a.lines.at(-1)?.state, "Received");
  assert.ok(observed.length >= 3 && observed.every((p) => p.t === "route"));
  assert.ok(!JSON.stringify(observed).includes("only you"));
  for (const r of [host, ...others]) assert.equal(r.lines.length, 1);
  b.close();
  await flush();
  assert.equal(host.members.size, 14);
  assert.equal(a.privateChats.size, 0);
  assert.throws(() => a.send(b.me, "lost"));
  const next = create(t);
  await connect(host, next);
  assert.notEqual(next.me, b.me);
  assert.equal(next.lines.length, 0);
  await host.finish();
  await flush();
  assert.ok(guests.every((g) => g.ended));
});
test("admission, lock, duplicate handling, forged names and bad input isolated", async (t) => {
  const h = create(t, true),
    a = create(t),
    b = create(t);
  await connect(h, a);
  await connect(h, b, false);
  h.send(0, "members only");
  await flush();
  assert.equal(b.lines.length, 0);
  h.lock();
  await flush();
  assert.ok(b.ended);
  h.lock();
  const c = create(t);
  await connect(h, c);
  const s = c.connections.get(1)!.session;
  const p = { t: "say", from: a.me, text: "once", id: crypto.randomUUID() };
  s.send(p);
  s.send(p);
  await flush();
  assert.equal(a.lines.length, 2);
  assert.equal(a.lines.at(-1)?.from, c.me);
  s.send({ ...p, text: "x".repeat(501) });
  await flush();
  assert.ok(c.ended && !h.ended && !a.ended);
  assert.equal(h.members.size, 2);
});
test("simultaneous private selection, private to host and rejection", async (t) => {
  const h = create(t, true),
    a = create(t),
    b = create(t);
  await connect(h, a);
  await connect(h, b);
  a.privateSession(b.me);
  b.privateSession(a.me);
  await flush();
  const left = a.privateChats.get(b.me)!,
    right = b.privateChats.get(a.me)!;
  assert.ok(left.code && left.code === right.code);
  left.close();
  await flush();
  assert.equal(b.privateChats.size, 0);
  const s = h.privateSession(b.me);
  await flush();
  s.accept();
  b.privateChats.get(1)!.accept();
  await flush();
  b.send(1, "Host only");
  await flush();
  assert.equal(h.lines[0].text, "Host only");
  assert.equal(a.lines.length, 0);
});
test("removal ends only that link, and no confirmation is invented for a lost message", async (t) => {
  const h = create(t, true),
    a = create(t),
    b = create(t);
  await connect(h, a);
  await connect(h, b);
  await h.remove(b.me);
  await flush();
  assert.equal(b.ended, true);
  assert.equal(a.members.size, 2);
  a.send(0, "test");
  await flush();
  assert.equal(a.lines[0].state, "Received by 1 of 1");
  a.send(0, "lost in transit");
  a.close();
  await flush();
  assert.equal(a.lines.at(-1)?.state, "Unconfirmed");
  assert.equal(h.lines.length, 1);
});
