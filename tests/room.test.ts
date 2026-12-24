import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { type Link, type Packet } from "../src/protocol";
import { Assembly, fragments, listen, type RadioEvent } from "../src/radio";
import { Room } from "../src/room";

function create(t: TestContext, host = false, name = "Clover") {
  const room = new Room(host, "123456", name);
  t.after(() => room.close());
  return room;
}
async function connect(host: Room, guest: Room, verify = true, relay?: Room) {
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
  if (relay) relay.bridge.subscriber(left);
  else host.attach(left);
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

test("late receipt updates a partial count while another recipient stays silent", async (t) => {
  const h = create(t, true),
    a = create(t),
    b = create(t);
  await connect(h, a);
  await connect(h, b);
  const ack = a.connections.get(1)!.session;
  const late: Packet[] = [];
  const original = ack.send.bind(ack);
  ack.send = (p) => {
    late.push(p);
  };
  b.connections.get(1)!.session.send = () => {};
  h.send(0, "hi");
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 2600));
  assert.equal(h.lines[0].state, "Received by 0 of 2");
  original(late[0]);
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(h.lines[0].state, "Received by 1 of 2");
});

for (const viaRelay of [false, true])
  test(
    "75 texts through 15 radio queues" +
      (viaRelay ? " with two relayed guests" : " on direct links"),
    async (t) => {
      const host = create(t, true),
        users = [host, ...Array.from({ length: 14 }, () => create(t))];
      const callbacks: ((event: Partial<RadioEvent>) => void)[] = [];
      const drops: string[] = [];
      for (const [index, user] of users.entries()) {
        await listen(
          () => {},
          (link) =>
            index === 1 && !link.initiator
              ? user.bridge.subscriber(link)
              : user.attach(link),
          () => assert.fail("radio error"),
          () => {},
          () => true,
          {
            async addListener(_, listener) {
              callbacks[index] = listener;
              return { remove: async () => {} };
            },
            async write({ id, data }) {
              callbacks[id ? Number(id) : viaRelay && index > 12 ? 1 : 0]({
                type: "data",
                id: id ? "" : String(index),
                data,
              });
            },
            async stop() {
              drops.push(String(index));
            },
            async drop({ id }) {
              drops.push(id);
            },
          },
        );
        if (!index) continue;
        callbacks[viaRelay && index > 12 ? 1 : 0]({
          type: "up",
          central: false,
          id: String(index),
          mtu: 20,
        });
        callbacks[index]({ type: "up", central: true, id: "", mtu: 20 });
        await flush();
        const session = user.connections.get(1)!.session;
        const other = host.connections.get(index + 1)!.session;
        assert.ok(session.code && session.code === other.code);
        session.accept();
        other.accept();
        await flush();
      }
      for (let n = 0; n < 5; n++) for (const u of users) u.send(0, "text" + n);
      await flush();
      assert.deepEqual(drops, []);
      for (const u of users) {
        assert.equal(u.members.size, 15);
        assert.equal(new Set(u.lines.map((l) => l.id)).size, 75);
        for (const l of u.lines.filter((l) => l.from === u.me))
          assert.equal(l.state, "Received by 14 of 14");
      }
    },
  );

test("two-hop group, admission at host, private sessions, relay loss", async (t) => {
  const host = create(t, true),
    relay = create(t),
    guest = create(t),
    other = create(t);
  await connect(host, relay);
  await connect(host, other);
  await connect(host, guest, true, relay);
  assert.equal(host.members.size, 4);
  assert.equal(guest.relayAllowed, false);
  assert.equal(relay.relayAllowed, true);
  guest.send(0, "two hops");
  await flush();
  assert.equal(guest.lines[0].state, "Received by 3 of 3");
  const a = guest.privateSession(other.me);
  await flush();
  const b = other.privateChats.get(guest.me)!;
  assert.equal(a.code, b.code);
  a.accept();
  b.accept();
  await flush();
  guest.send(other.me, "private");
  await flush();
  assert.equal(other.lines[1].text, "private");
  assert.equal(relay.lines.length, 1);
  relay.close();
  await flush();
  assert.ok(guest.ended);
  assert.equal(host.members.size, 2);
});
test("automatic return pins both keys and retries only outstanding authorized posts", async (t) => {
  const h = create(t, true),
    g = create(t),
    other = create(t);
  await connect(h, g);
  await connect(h, other);
  const id = g.me;
  g.reconnect = () => {};
  h.send(0, "interrupted");
  g.connections.get(1)!.session.close();
  await flush();
  assert.equal(g.recovering, true);
  assert.equal(g.lines.length, 0);
  h.send(0, "after departure");
  await flush();
  await connect(h, g, false);
  assert.equal(g.me, id);
  assert.equal(g.recovering, false);
  assert.deepEqual(
    g.lines.map((l) => l.text),
    ["interrupted"],
  );
  assert.equal(h.lines[0].state, "Received by 2 of 2");
  g.connections.get(1)!.session.close();
  await flush();
  const impostor = create(t, true);
  await connect(impostor, g, false);
  assert.ok(g.ended);
  assert.equal(impostor.members.size, 1);
});
