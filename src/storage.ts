import { openDB, type DBSchema } from "idb";
import { Capacitor } from "@capacitor/core";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { b64, bytes, check } from "./protocol";
export type Person = { id: string; name: string; time: number };
export type Kind = "text" | "photo" | "voice";
export type Message = {
  peer: string;
  id: string;
  mine: boolean;
  time: number;
  seq: number;
  kind: Kind;
  text: string;
  state: "Queued" | "Sent" | "Delivered" | "Failed";
  tries: number;
  blob?: Blob | ArrayBuffer;
  thumb?: Blob | ArrayBuffer;
};
interface Store extends DBSchema {
  people: { key: string; value: Person };
  chats: {
    key: [string, string];
    value: Message;
    indexes: { peer: string; outbox: [string, string] };
  };
  settings: { key: string; value: string };
}
export function database(name = "NearTalk") {
  return openDB<Store>(name, 2, {
    upgrade(db, previous, _, transaction) {
      if (previous === 0) {
        db.createObjectStore("people", { keyPath: "id" });
        db.createObjectStore("settings");
        db.createObjectStore("chats", { keyPath: ["peer", "id"] }).createIndex(
          "peer",
          "peer",
        );
      }
      transaction.objectStore("chats").createIndex("outbox", ["peer", "state"]);
    },
  });
}
export type DB = Awaited<ReturnType<typeof database>>;
export async function identity(db: DB) {
  const native = Capacitor.isNativePlatform();
  const read = () =>
    native ? SecureStorage.getItem("identity") : db.get("settings", "identity");
  let s = await read();
  if (!s) {
    s = b64(crypto.getRandomValues(new Uint8Array(32)));
    if (native) await SecureStorage.setItem("identity", s);
    else {
      try {
        await db.add("settings", s, "identity");
      } catch {
        s = await read();
      }
    }
  }
  check(s && bytes(s).length === 32);
  return bytes(s);
}
export async function history(db: DB, peer: string) {
  const chats = await db.getAllFromIndex("chats", "peer", peer);
  return chats.sort((a, b) => a.time - b.time || a.seq - b.seq);
}
export async function forget(db: DB, peer: string) {
  const t = db.transaction(["people", "chats"], "readwrite");
  await t.objectStore("people").delete(peer);
  for await (const c of t.objectStore("chats").index("peer").iterate(peer))
    await c.delete();
  await t.done;
}
export function changed(people: Person[], id: string, name: string) {
  return people.some(
    (p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase(),
  );
}

// Old installations may have Blob-backed rows. New records keep attachment
// bytes in the transaction itself, including across WebView restarts.
export function attachment(m: Message, thumbnail = false) {
  const data = thumbnail && m.thumb ? m.thumb : m.blob;
  return data instanceof ArrayBuffer
    ? new Blob([data], {
        type: m.kind === "voice" ? "audio/wav" : "image/jpeg",
      })
    : data;
}
