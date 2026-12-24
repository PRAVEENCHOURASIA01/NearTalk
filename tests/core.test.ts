import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Assembly, fragments } from "../src/radio";
import {
  check,
  encodeSignal,
  Frames,
  Session,
  type Link,
  type Packet,
  b64,
} from "../src/protocol";
import { database, history, identity, forget, changed } from "../src/storage";
import { Delivery, digest } from "../src/delivery";
import { wav, validateMedia } from "../src/media";
import { deflateSync } from "fflate";
import { setTimeout as delay } from "node:timers/promises";
import QR from "qrcode";
import jsQR from "jsqr";

const key = () => crypto.getRandomValues(new Uint8Array(32));
function pair(kind: Link["kind"], aKey = key(), bKey = key(), expected = "") {
  const aIn = new Assembly(),
    bIn = new Assembly();
  let corrupt = false;
  function send(to: Link, assembly: Assembly, a: Uint8Array) {
    const packets = fragments(a, 20);
    if (corrupt) packets[0][2] ^= 1;
    queueMicrotask(() => {
      for (const p of packets) {
        const m = assembly.add(p);
        if (m) to.data?.(m);
      }
    });
  }
  const a: Link = {
    initiator: true,
    kind,
    binding: "test",
    send: (data) => send(b, bIn, data),
    close() {},
  };
  const b: Link = {
    initiator: false,
    kind,
    binding: "test",
    send: (data) => send(a, aIn, data),
    close() {},
  };
  const left = new Session(a, aKey, expected),
    right = new Session(b, bKey);
  left.start();
  return {
    left,
    right,
    tamper() {
      corrupt = true;
    },
  };
}
async function paired(kind: Link["kind"], a = key(), b = key()) {
  const pair1 = pair(kind, a, b);
  await delay(10);
  const { left, right } = pair1;
  assert.equal(left.code, right.code);
  assert.equal(left.code.length, 10);
  assert.throws(() => left.send({ t: "text" }));
  left.accept();
  await delay(1);
  assert.equal(right.ready, false);
  right.accept();
  await delay(2);
  check(left.ready && right.ready);
  return pair1;
}
test("minimum and negotiated packet sizes, sequence wrap, malformed and overflow", () => {
  const a = crypto.getRandomValues(new Uint8Array(24576));
  for (const mtu of [20, 182, 244, 512]) {
    const assembly = new Assembly(),
      packets = fragments(a, mtu);
    assert.ok(packets.every((x) => x.length <= mtu));
    assert.deepEqual(packets.map((p) => assembly.add(p)).at(-1), a);
  }
  assert.throws(() => fragments(a, 19));
  assert.throws(() => fragments(new Uint8Array(24577), 20));
  assert.throws(() => new Assembly().add(new Uint8Array([3, 2, 7])));
  assert.throws(() => new Assembly().add(new Uint8Array(1)));
});
test("two-way Noise over simulated 20-byte GATT, mutual consent, tamper rejection", async () => {
  const { left, right, tamper } = await paired("Bluetooth");
  const received: unknown[] = [];
  left.packet = right.packet = (p) => received.push(p.text);
  left.send({ t: "msg", text: "こんにちは" });
  right.send({ t: "msg", text: "नमस्ते 🌱" });
  await delay(3);
  assert.deepEqual(received, ["こんにちは", "नमस्ते 🌱"]);
  tamper();
  left.send({ t: "msg", text: "corrupt" });
  await delay(3);
  assert.ok(right.closed);
  assert.equal(received.length, 2);
});
test("reconnect pins key, changed keys fail closed", async () => {
  const a = key(),
    b = key();
  const { left } = await paired("Bluetooth", a, b);
  const other = pair("Wi-Fi", a, key(), left.peer);
  await delay(10);
  assert.ok(other.left.closed && !other.left.ready);
  assert.ok(
    changed([{ id: left.peer, name: "Elm", time: 1 }], "different", "ELM"),
  );
});
test("QR frames decode as images, allow duplicates, reject non-host candidates and oversize input", () => {
  const d = {
    type: "offer" as const,
    sdp:
      "m=audio 9 UDP\r\nm=application 9 UDP\r\na=candidate:1 1 udp 1 example.local 1221 typ host\r\na=test:" +
      b64(crypto.getRandomValues(new Uint8Array(860))),
  };
  const parts = encodeSignal(d).reverse(),
    f = new Frames();
  assert.ok(parts.length > 1);
  for (const line of parts) {
    const m = QR.create(line).modules,
      n = (m.size + 8) * 4;
    const img = new Uint8ClampedArray(n * n * 4).fill(255);
    for (let i = 0; i < n * n; i++) {
      const y = Math.floor(i / n / 4) - 4,
        x = Math.floor((i % n) / 4) - 4;
      if (x >= 0 && x < m.size && y >= 0 && y < m.size && m.get(y, x))
        img.fill(0, i * 4, i * 4 + 3);
    }
    assert.equal(jsQR(img, n, n)?.data, line);
  }
  f.add(parts[0]);
  assert.deepEqual(parts.map((x) => f.add(x)).at(-1), d);
  assert.throws(() => new Frames().add("junk"));
  assert.throws(() =>
    new Frames().add(
      "NT1.00000000.0.1." + b64(deflateSync(new Uint8Array(100000))),
    ),
  );
  const g = new Frames();
  assert.throws(() =>
    encodeSignal({ ...d, sdp: d.sdp.replace("typ host", "typ relay") }).map(
      (x) => g.add(x),
    ),
  );
});
test("durable receipt, duplicate rejection, restart, BLE → Wi-Fi and forgetting", async () => {
  const db = await database("delivery"),
    local = await identity(db),
    remote = key();
  const { left, right } = await paired("Bluetooth", local, remote);
  const a = new Delivery(db, () => {}, assert.fail);
  const bdb = await database("other"),
    b = new Delivery(bdb, () => {}, assert.fail);
  const redeliver: Packet[] = [];
  left.packet = (p) => void a.receive(left, p);
  right.packet = (p) => {
    redeliver.push(p);
    void b.receive(right, p);
  };
  a.attach(left);
  b.attach(right);
  await a.queue(left.peer, "text", "hi");
  await delay(60);
  assert.equal((await history(db, left.peer))[0].state, "Delivered");
  await b.receive(right, redeliver[0]);
  assert.equal((await history(bdb, right.peer)).length, 1);
  a.attach();
  b.attach();
  await a.queue(left.peer, "text", "later");
  db.close();
  const again = await database("delivery");
  assert.deepEqual(await identity(again), local);
  const next = await paired("Wi-Fi", local, remote);
  const resume = new Delivery(again, () => {}, assert.fail);
  next.left.packet = (p) => void resume.receive(next.left, p);
  next.right.packet = (p) => void b.receive(next.right, p);
  resume.attach(next.left);
  b.attach(next.right);
  await delay(60);
  assert.deepEqual(
    (await history(bdb, right.peer)).map((m) => m.text),
    ["hi", "later"],
  );
  await forget(again, left.peer);
  assert.deepEqual(await history(again, left.peer), []);
  resume.attach();
  b.attach();
});
test("interrupted file cannot survive session loss, invalid frames close session", async () => {
  const db = await database("file"),
    file = wav(new Int16Array(16000));
  await validateMedia(file, "voice");
  await assert.rejects(validateMedia(new Blob([new Uint8Array(50)]), "voice"));
  const d = new Delivery(
    db,
    () => {},
    () => {},
  );
  const { left } = await paired("Wi-Fi");
  d.attach(left);
  const id = crypto.randomUUID();
  await d.receive(left, {
    t: "msg",
    kind: "voice",
    id,
    seq: 1,
    text: "",
    size: file.size,
    hash: await digest(file),
  });
  await d.receive(left, {
    t: "part",
    id,
    i: 0,
    data: b64(new Uint8Array(await file.slice(0, 12288).arrayBuffer())),
  });
  d.attach();
  assert.deepEqual(await history(db, left.peer), []);
  d.attach(left);
  await d.receive(left, { t: "part", id, i: 12288, data: "AAAA" });
  assert.ok(left.closed);
});

test("only encrypted application records reach either transport", async () => {
  for (const kind of ["Bluetooth", "Wi-Fi"] as const) {
    const { left, right } = await paired(kind);
    const seen: Uint8Array[] = [];
    const forward = left.link.send;
    left.link.send = (data) => {
      seen.push(data.slice());
      forward(data);
    };
    const text = "Private test message " + crypto.randomUUID();
    let received = 0;
    right.packet = (p) => {
      assert.equal(p.text, text);
      received++;
    };
    left.send({ t: "msg", text });
    left.send({ t: "msg", text });
    await delay(5);
    assert.equal(received, 2);
    assert.notDeepEqual(seen[0], seen[1]);
    for (const record of seen)
      assert.equal(new TextDecoder().decode(record).includes(text), false);
    forward(seen[0]);
    await delay(5);
    assert.equal(received, 2);
    assert.ok(right.closed);
  }
});
test("Bluetooth voice note is compact, durable, and yields to text", async () => {
  const a = await database("voice-a"),
    b = await database("voice-b");
  const { left, right } = await paired("Bluetooth");
  const tx = new Delivery(a, () => {}, assert.fail),
    rx = new Delivery(b, () => {}, assert.fail);
  const source = wav(
    Int16Array.from({ length: 16000 }, (_, i) => 10000 * Math.sin(i / 6)),
  );
  const types: string[] = [];
  let size = 0;
  left.link.drain = () => delay(3);
  right.packet = (p) => {
    if (p.t === "msg" && p.kind === "voice") size = Number(p.size);
    void rx.receive(right, p);
  };
  left.packet = (p) => void tx.receive(left, p);
  tx.attach(left);
  rx.attach(right);
  left.send({ t: "wav", compact: 1, audio: true });
  right.send({ t: "wav", compact: 1, audio: true });
  await tx.queue(left.peer, "voice", "", source);
  await delay(15);
  await tx.queue(left.peer, "text", "during media");
  for (let i = 0; i < 120; i++) {
    const rows = await history(a, left.peer);
    for (const row of rows)
      if (row.state === "Delivered" && !types.includes(row.kind))
        types.push(row.kind);
    if (types.length === 2) break;
    await delay(10);
  }
  assert.deepEqual(types, ["text", "voice"]);
  assert.equal(size, 8000);
  tx.attach();
  rx.attach();
  b.close();
  const reopened = await database("voice-b");
  const voice = (await history(reopened, right.peer)).find(
    (m) => m.kind === "voice",
  );
  assert.ok(voice?.blob instanceof ArrayBuffer);
  assert.equal(voice.blob.byteLength, source.size);
  await validateMedia(new Blob([voice.blob]), "voice");
});
