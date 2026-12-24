import "./style.css";
import sodium from "libsodium-wrappers";
import { Capacitor } from "@capacitor/core";
import {
  createElement,
  ArrowLeft,
  ArrowRight,
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Image,
  ArrowUp,
  QrCode,
  ScanLine,
  Check,
  Wifi,
  Bluetooth,
  X,
  Search,
  MessageCircle,
  CirclePlus,
  ChevronRight,
  Ellipsis,
  UsersRound,
  LockKeyhole,
  Plus,
  Copy,
  Radio,
  Volume2,
  type IconNode,
} from "lucide";
import {
  attachment,
  database,
  identity,
  history,
  changed,
  forget,
  type Message,
} from "./storage";
import { Frames, check } from "./protocol";
import { Connections } from "./connect";
import { Delivery } from "./delivery";
import { Codes } from "./qr";
import { Room } from "./room";
import { mountRoom } from "./roomView";
import { discoveryCode, radio } from "./radio";
import { Calls } from "./calls";
import { Recorder, picture, bluetoothPhoto } from "./media";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) =>
  document.querySelector<T>(sel)!;
const main = $("main"),
  dialog = $<HTMLDialogElement>("dialog"),
  picker = $<HTMLInputElement>("#picker");
const icon = (i: IconNode) =>
  createElement(i, { "aria-hidden": "true" }).outerHTML;
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function btn(id: string, text: string, i?: IconNode, style = "") {
  return `<button type="button" data-id="${id}" class="${style}" aria-label="${text}">${i ? icon(i) : ""}${style.includes("round") ? "" : text}</button>`;
}
const native = Capacitor.isNativePlatform(),
  android = Capacitor.getPlatform() === "android";
const logo =
  '<div class="logo"><img width="38" height="38" alt="" src="./mark.svg">NearTalk</div>';
let toastTimer: ReturnType<typeof setTimeout>;
function toast(s: string) {
  (dialog.open ? dialog : document.body).append($("#toast"));
  clearTimeout(toastTimer);
  $("#toast").textContent = s;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 6500);
}
const codes = new Codes();
let recorder: Recorder | undefined,
  preview: Blob | undefined,
  photoURL = "",
  clock: ReturnType<typeof setInterval>;
function dismiss() {
  codes.stop();
  clearInterval(clock);
  recorder?.stop();
  recorder = undefined;
  if (photoURL) URL.revokeObjectURL(photoURL);
  document.body.append($("#toast"));
  preview = undefined;
  dialog.close();
  dialog.innerHTML = "";
}
function sheet(title: string, body: string) {
  dismiss();
  dialog.innerHTML = `<div class="row"><h2 id="title">${title}</h2>${btn("close", "Close", X, "round")}</div>${body}`;
  dialog.showModal();
}
let cacheMessage = native
  ? "Built in · Opens offline"
  : "Checking offline files…";
async function offline(repair = false) {
  if (!native) {
    cacheMessage = "Files missing · Tap here online to repair";
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.register("./sw.js");
        await navigator.serviceWorker.ready;
        const channel = new MessageChannel();
        channel.port1.onmessage = (e) => {
          if (e.data) cacheMessage = "Ready offline · Files saved";
          if ($("#cache")) $("#cache").textContent = cacheMessage;
        };
        reg.active?.postMessage(repair ? "repair" : "check", [channel.port2]);
      }
    } catch {
      /* Show the missing-files message */
    }
  }
  if ($("#cache")) $("#cache").textContent = cacheMessage;
}
async function start() {
  await sodium.ready;
  const db = await database();
  let nickname = (await db.get("settings", "nickname")) || "";
  let people = await db.getAll("people"),
    peer = "",
    revision = 0,
    hotspot = "",
    cacheUrls = new Map<string, string>();
  let frames = new Frames(),
    parts: string[] = [],
    expectedAnswer = false;
  const names = new Map<string, string>();
  let devices: { id: string; code: string }[] = [];
  let roomAction: ((id: string) => void) | undefined;
  let joining = false;
  function enterRoom(host: boolean, code: string) {
    dismiss();
    const room = (conn.room = new Room(host, code, nickname));
    conn.configure(room);
    roomAction = mountRoom(room, main, esc, btn, async () => {
      await room.finish();
      if (conn.room !== room) return;
      conn.leave();
      roomAction = undefined;
      render();
    });
  }
  const active = () =>
    peer && peer === conn.current?.peer ? conn.current : undefined;
  const conn: Connections = new Connections(
    await identity(db),
    (msg) => {
      dismiss();
      toast(msg);
      render();
    },
    () => nickname,
  );
  const delivery = new Delivery(
    db,
    (m) => void messages(m),
    toast,
    () => conn.wifi?.channel?.bufferedAmount || 0,
  );
  const calls = new Calls($<HTMLAudioElement>("#remote"), renderCall, toast);
  function clean() {
    for (const url of cacheUrls.values()) URL.revokeObjectURL(url);
    cacheUrls = new Map();
  }
  function url(id: string, b: Blob) {
    if (!cacheUrls.has(id)) cacheUrls.set(id, URL.createObjectURL(b));
    return cacheUrls.get(id)!;
  }
  function nameOf(id: string) {
    return (
      names.get(id) || people.find((p) => p.id === id)?.name || "Nearby phone"
    );
  }
  function status(id: string) {
    return id !== conn.current?.peer
      ? "Disconnected"
      : conn.current.link.kind === "Wi-Fi"
        ? "Wi-Fi · Ready"
        : "Bluetooth · Ready";
  }
  function avatar(name: string, id: string) {
    return `<b aria-hidden="true" class="avatar" style="--tone:${[159, 234, 32, 337, 182][id.charCodeAt(0) % 5]}">${esc(Array.from(name)[0]?.toUpperCase() || "?")}</b>`;
  }
  function header() {
    return `<header class="row">${logo}<button type="button" data-id="profile" class="profile" aria-label="Your profile">${avatar(nickname, nickname)}</button></header>`;
  }
  function nicknameInput() {
    return `<label>Nickname<input id="nick" maxlength="32" autocomplete="off" value="${esc(nickname || "Clover " + (10 + Math.floor(Math.random() * 90)))}"></label>`;
  }
  const pairing = () =>
    `<div class="pair">${btn("show", "Show code", QrCode)}${btn("scan", "Scan code", ScanLine)}</div>`;
  const hot = () =>
    android
      ? hotspot
        ? btn("join", "Join Wi-Fi code", Wifi) +
          btn("stopHot", "Stop hotspot", X, "plain")
        : btn("hot", "Start a hotspot", Radio, "plain")
      : "";
  const help =
    "<p>Join the same Wi-Fi or hotspot. One person shows a code and the other scans it. Keep both apps open.</p>";
  const drafts = new Map<string, string>();
  let lastPeer = "";
  let follow = false;
  function render() {
    if (conn.room) return;
    if (lastPeer && $("#text"))
      drafts.set(lastPeer, $<HTMLTextAreaElement>("#text").value);
    lastPeer = peer;
    const draft = drafts.get(peer) || "";
    revision++;
    clean();
    if (!nickname) {
      main.innerHTML = `<section class="welcome">${logo}<div class="hero"><img width="280" alt="" src="./near.svg"><h1>Talk nearby.<br><em>Even offline.</em></h1><p>${native ? "Chat over Bluetooth. No Wi-Fi, mobile data or account needed." : "Chat on the same Wi-Fi or hotspot. No internet or account needed."}</p></div>${nicknameInput()}${btn("find", "Find someone", ArrowRight, "primary next")}<footer><button id="cache" class="plain" data-id="cache">${cacheMessage}</button></footer></section>`;
    } else if (!peer) {
      const term = $<HTMLInputElement>("#filter")?.value;
      main.innerHTML = `<section class="inbox">${header()}
        <div class="panel"><img class="orbit" alt="" src="./near.svg"><span class="eyebrow">${icon(native ? Bluetooth : Wifi)}${native ? "BLUETOOTH" : "LOCAL WI-FI"}</span>
        <h1>${native ? "Chat nearby" : "Connect phones"}</h1><p>${native ? "Private chat without<br>mobile data or Wi-Fi." : "Join the same Wi-Fi or hotspot.<br>No internet needed."}</p>
        ${native ? btn("ble", "Use Bluetooth", ArrowRight, "primary next") : pairing()}</div>
        ${native ? '<div class="row groups">' + btn("roomHost", "Start group", UsersRound) + btn("roomFind", "Join group", CirclePlus) + '</div><details class="local"><summary>' + icon(Wifi) + "Wi-Fi for calls & web phones" + icon(ChevronRight) + "</summary><p>Join the same Wi-Fi or hotspot, even without internet.</p>" + pairing() + hot() + "</details>" : ""}
        <div class="row recent"><h2>Recent chats</h2>${people.length ? btn("filter", "Search chats", Search, "round plain") : ""}</div>
        <input id="filter" type="search" aria-label="Search by name" placeholder="Search by name" hidden>
        <div class="people">${
          people
            .sort((a, b) => b.time - a.time)
            .map(
              (p, i) =>
                `<button data-id="peer-${i}" class="person">${avatar(p.name, p.id)}<span><bdi>${esc(p.name)}</bdi><small>${status(p.id)} · ${esc(p.id.slice(0, 6))}</small></span><time>${new Date(p.time).toLocaleDateString([], { month: "short", day: "numeric" })}</time>${icon(ChevronRight)}</button>`,
            )
            .join("") ||
          `<div class="empty">${icon(MessageCircle)}<strong>No chats yet</strong><small>Your private chats will appear here.</small></div>`
        }</div>
        <footer><button id="cache" data-id="cache" class="plain">${cacheMessage}</button></footer></section>`;
      const filter = $<HTMLInputElement>("#filter");
      const apply = () => {
        main
          .querySelectorAll<HTMLElement>(".person")
          .forEach(
            (el) =>
              (el.hidden = !el.textContent
                ?.toLocaleLowerCase()
                .includes(filter.value.trim().toLocaleLowerCase())),
          );
      };
      filter.oninput = apply;
      if (term) {
        filter.hidden = false;
        filter.value = term;
        apply();
      }
    } else {
      main.innerHTML = `<div class="chat"><header class="row">${btn("home", "Back", ArrowLeft, "round")}${avatar(nameOf(peer), peer)}<div class="grow"><strong id="person">${esc(nameOf(peer))}</strong><small id="status">${status(peer)}</small></div>${btn("call", "Call", Phone, "round")}${btn("menu", "Chat options", Ellipsis, "round")}</header>${!active() ? btn("reconnect", "Reconnect", Plus, "plain") : ""}<div id="thread" role="log" aria-label="Conversation"></div><div class="composer">${btn("photo", "Photo", Image, "round plain")}<textarea rows="1" id="text" maxlength="3000" aria-label="Message" placeholder="Message"></textarea>${btn("note", "Voice note", Mic, "round plain")}${btn("send", "Send", ArrowUp, "round primary")}</div></div>`;
      $<HTMLTextAreaElement>("#text").value = draft;
      void messages();
    }
  }
  async function messages(change?: Message) {
    if (change && change.peer !== peer) return;
    if (!peer || !$("#thread")) {
      if (nickname && !peer) render();
      return;
    }
    const v = change ? revision : ++revision;
    const rows = change ? [change] : await history(db, peer);
    if (v !== revision) return;
    const thread = $("#thread"),
      bottom =
        thread.scrollHeight - thread.scrollTop - thread.clientHeight < 90;
    if (!change) {
      const ids = new Set(rows.map((m) => m.id));
      for (const el of thread.querySelectorAll("article"))
        if (!ids.has(el.id)) el.remove();
    }
    if (!thread.firstElementChild)
      thread.innerHTML = `<small class="secure">${icon(LockKeyhole)} End-to-end encrypted</small>`;
    for (const m of rows) {
      let el = document.getElementById(m.id);
      if (!el) {
        el = document.createElement("article");
        el.id = m.id;
        el.className = m.mine ? "mine" : "";
        el.innerHTML = `<div class="bubble">${content(m)}</div><small></small>`;
        thread.append(el);
      }
      const progress = delivery.progress.get(m.id);
      const time = new Date(m.time).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const label =
        time +
        (m.mine
          ? " · " +
            (progress !== undefined
              ? Math.round(progress * 100) + "%"
              : m.state)
          : "");
      el.querySelector("small")!.innerHTML =
        label +
        (m.state === "Failed" && (m.kind === "text" || m.blob)
          ? btn("retry-" + m.id, "Retry", undefined, "plain")
          : "") +
        (m.mine && m.state !== "Delivered" && m.blob
          ? btn("cancel-" + m.id, "Cancel", undefined, "plain")
          : "");
    }
    if (bottom || follow) {
      thread.scrollTop = thread.scrollHeight;
      follow = false;
    }
    for (const img of thread.querySelectorAll("img"))
      if (!img.complete && bottom)
        img.onload = () => (thread.scrollTop = thread.scrollHeight);
  }
  function content(m: Message) {
    if (m.kind === "text") return esc(m.text);
    if (!m.blob) return "Attachment unavailable";
    if (m.kind === "voice")
      return `<audio controls preload="metadata" src="${url(m.id, attachment(m)!)}"></audio>`;
    return `<button class="photo" data-id="view-${m.id}"><img alt="Open photo" src="${url(m.id, attachment(m, true)!)}"></button>`;
  }
  function renderCall() {
    if (calls.state === "idle") {
      if ($("#callUI")) dismiss();
      return;
    }
    const live = calls.state === "live",
      incoming = calls.state === "incoming";
    sheet(
      esc(nameOf(conn.current?.peer || peer)),
      `<div id="callUI"><h3>${live ? "In call" : incoming ? "Incoming call" : calls.state === "calling" ? "Calling…" : "Connecting…"}</h3><p>Keep NearTalk open. Your microphone is used when the call connects.</p>${live ? btn("mute", calls.muted ? "Unmute" : "Mute", calls.muted ? MicOff : Mic) + btn("play", "Play audio", Volume2) + ("selectAudioOutput" in navigator.mediaDevices ? btn("speaker", "Change speaker", Volume2) : "") : incoming ? btn("accept", "Accept", Phone, "primary") : ""}${btn("end", incoming ? "Decline" : "Hang up", PhoneOff, "danger")}</div>`,
    );
  }
  conn.ready = (s) => {
    dismiss();
    peer = s.peer;
    conn.expected = "";
    delivery.attach(s);
    s.send({
      t: "wav",
      audio: !!document.createElement("audio").canPlayType("audio/wav"),
      compact: 1,
    });
    render();
  };
  conn.message = (s, p) => {
    if (p.t === "name") {
      check(
        typeof p.value === "string" && p.value.trim() && p.value.length <= 32,
      );
      const name = p.value,
        id = s.peer;
      if (changed(people, id, name))
        toast(
          "A different identity uses this name. Their chats stay separate.",
        );
      names.set(id, name);
      const person = { name, id, time: Date.now() };
      people = [...people.filter((x) => x.id !== id), person];
      void db.put("people", person);
      if (peer === id && $("#person")) {
        $("#person").textContent = name;
        $(".chat .avatar").outerHTML = avatar(name, id);
      }
    } else if (["ring", "answer", "hang"].includes(p.t)) {
      check(s.link.kind === "Wi-Fi");
      if (p.t === "ring") {
        if (dialog.open) s.send({ t: "hang" });
        else calls.ring(s, conn.wifi!, true);
      }
      if (p.t === "answer") void calls.join(false);
      if (p.t === "hang") calls.end(false);
    } else void delivery.receive(s, p);
  };
  conn.lost = () => {
    delivery.attach();
    calls.end(false);
    dismiss();
    render();
  };
  conn.hotspotEnded = () => {
    hotspot = "";
    render();
    toast("Hotspot stopped.");
  };
  conn.verify = (s) =>
    sheet(
      "Compare codes",
      `<p>Read this code together. Confirm only if both phones show the same code.</p><div class="digits">${s.code.slice(0, 5)} ${s.code.slice(5)}</div>${btn("match", "Codes match", Check, "primary")}${btn("close", "Different codes", X, "plain")}`,
    );
  conn.found = (id, code) => {
    if (!$("#found")) return;
    devices.push({ id, code });
    $("#found").insertAdjacentHTML(
      "beforeend",
      btn(
        "device-" + (devices.length - 1),
        (joining ? "Group " : "Phone ") + code,
        Bluetooth,
      ),
    );
  };
  conn.codes = (list, answer) => {
    parts = list;
    sheet(
      answer ? "Scan this back" : "Connect phones",
      `<p>${answer ? "Have the first phone scan this reply." : "Ask the other person to tap Scan code."} Keep this code private.</p><canvas></canvas><small id="frame"></small>${answer ? "" : btn("reply", "Scan reply", ScanLine, "primary")}<details><summary>Copy instead</summary><textarea id="code" aria-label="Private code" readonly>${parts.join("\n")}</textarea>${btn("copy", "Copy code", Copy)}</details>`,
    );
    codes.show($("canvas"), parts, $("#frame"));
  };
  function read(line: string) {
    try {
      const d = frames.add(line);
      $("#count").textContent =
        `${frames.parts.size} of ${frames.total} frames`;
      if (d) {
        check(d.type === (expectedAnswer ? "answer" : "offer"));
        sheet(
          "Connecting…",
          "<p>Allow local network access so the phones can talk directly.</p>",
        );
        void conn.pair(d);
      }
    } catch {
      frames = new Frames();
      toast(
        "Use a fresh Connect phones code. Scan all frames from the same phone.",
      );
    }
  }
  function scan(reply: boolean) {
    expectedAnswer = reply;
    frames = new Frames();
    sheet(
      reply ? "Scan reply" : "Scan code",
      `<p>The camera reads private pairing codes on this phone.</p><video muted playsinline hidden></video><small id="count"></small>${btn("camera", "Open camera", ScanLine, "primary")}<details><summary>Paste instead</summary><textarea id="paste" aria-label="Paste code" maxlength="14000"></textarea>${btn("use", "Use code", Check)}</details>`,
    );
  }
  function wifi() {
    if (active()?.link.kind === "Wi-Fi") return true;
    sheet(
      active() ? "Calls need local Wi-Fi" : "Reconnect",
      (active()
        ? "<p>Live calls need a faster link. Join the same Wi-Fi or a phone hotspot, even without internet. You can keep sending voice notes over Bluetooth.</p>"
        : native
          ? "<p>Use Bluetooth without a network, or pair over the same Wi-Fi.</p>"
          : help) +
        (active()
          ? btn("upgrade", "Connect over Wi-Fi", Wifi, "primary")
          : (native ? btn("ble", "Use Bluetooth", Bluetooth, "primary") : "") +
            pairing()) +
        hot(),
    );
    return false;
  }
  function previewMedia(b: Blob) {
    sheet(
      b.type === "audio/wav" ? "Voice note" : "Send photo?",
      (b.type === "audio/wav"
        ? '<audio id="preview" controls></audio>'
        : '<img id="preview" alt="Photo preview">') +
        (active()?.link.kind === "Bluetooth"
          ? "<p>Sending a smaller copy over Bluetooth. Keep both phones open.</p>"
          : "") +
        btn("share", "Send", ArrowUp, "primary") +
        btn("close", "Cancel", X, "plain"),
    );
    preview = b;
    photoURL = URL.createObjectURL(b);
    $<HTMLMediaElement>("#preview").src = photoURL;
  }
  picker.onchange = async () => {
    const who = peer,
      file = picker.files?.[0];
    picker.value = "";
    if (file)
      try {
        const blob =
          active()?.link.kind === "Bluetooth"
            ? await bluetoothPhoto(file)
            : await picture(file);
        if (who === peer && active() && !dialog.open) previewMedia(blob);
      } catch (e) {
        toast(
          e instanceof DOMException
            ? "Couldn’t read this photo (" + e.name + "). Try another image."
            : "Choose a JPEG, PNG or WebP photo under 15 MB.",
        );
      }
  };
  function stopRecord() {
    const r = recorder;
    recorder = undefined;
    if (!r) return;
    const blob = r.stop();
    if (blob.size > 44) previewMedia(blob);
    else {
      dismiss();
      toast("Hold on a little longer to record.");
    }
  }
  function cancel() {
    if (calls.state !== "idle") calls.end();
    conn.cancel();
    dismiss();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    cancel();
  };
  async function act(id: string) {
    if (id.startsWith("r-")) return roomAction?.(id);
    if (id.startsWith("peer-")) {
      peer = people[Number(id.slice(5))].id;
      render();
      return;
    }
    if (id.startsWith("device-")) {
      const selected = devices[Number(id.slice(7))];
      if (joining) enterRoom(false, selected.code);
      else sheet("Connecting…", "<p>Check the next code on both phones.</p>");
      try {
        await radio.connect({ id: selected.id });
      } catch {
        if (conn.room) conn.room.close();
        else {
          cancel();
          toast("Phone unavailable. Search again.");
        }
      }
      return;
    }
    if (id.startsWith("retry-") || id.startsWith("cancel-"))
      return delivery.modify(
        peer,
        id.slice(id.indexOf("-") + 1),
        id.startsWith("retry") ? "retry" : "cancel",
      );
    if (id.startsWith("view-")) {
      const msg = await db.get("chats", [peer, id.slice(5)]);
      if (msg?.blob)
        sheet(
          "Photo",
          `<img id="preview" alt="Photo" src="${url("full" + msg.id, attachment(msg)!)}">`,
        );
      return;
    }
    switch (id) {
      case "filter": {
        const field = $<HTMLInputElement>("#filter");
        field.hidden = !field.hidden;
        if (field.hidden) {
          field.value = "";
          field.dispatchEvent(new Event("input"));
        } else field.focus();
        break;
      }
      case "cache":
        await offline(true);
        break;
      case "find":
      case "save": {
        const name = $<HTMLInputElement>("#nick")
          .value.replace(/[\p{Cc}\p{Cf}]/gu, "")
          .trim();
        if (!name) {
          toast("Pick a nickname first.");
          return;
        }
        await db.put("settings", name, "nickname");
        nickname = name;
        dismiss();
        render();
        void navigator.storage?.persist?.();
        break;
      }
      case "profile":
        sheet(
          "Your profile",
          nicknameInput() +
            btn("save", "Save", Check, "primary") +
            "<p>Names are shared after confirmation. History stays on this device. Anyone with access to it may read chats.</p>" +
            btn("cache", cacheMessage, undefined, "plain"),
        );
        break;
      case "home":
        peer = "";
        render();
        break;
      case "close":
        cancel();
        break;
      case "reconnect":
        conn.expected = peer;
        wifi();
        break;
      case "menu":
        sheet(
          "Chat options",
          (active()
            ? "<p>End-to-end encrypted · " +
              active()!.link.kind +
              "</p><small>" +
              delivery.speed +
              "</small>"
            : "") +
            (active()?.link.kind === "Bluetooth"
              ? btn("faster", "Connect over Wi-Fi", Wifi)
              : "") +
            (active()
              ? btn("disconnect", "Disconnect", X)
              : btn("reconnect", "Reconnect", Plus)) +
            btn("forget", "Forget and delete chat", undefined, "danger") +
            hot(),
        );
        break;
      case "faster":
        wifi();
        break;
      case "disconnect":
        conn.disconnect();
        break;
      case "forget":
        sheet(
          "Delete this chat?",
          "<p>Messages, photos, voice notes and this identity will be removed here. Their copy stays on their phone.</p>" +
            btn("delete", "Delete on this phone", undefined, "danger"),
        );
        break;
      case "delete": {
        if (active()) conn.disconnect();
        await forget(db, peer);
        names.delete(peer);
        drafts.delete(peer);
        lastPeer = "";
        people = people.filter((p) => p.id !== peer);
        peer = "";
        dismiss();
        render();
        break;
      }
      case "ble":
      case "show":
      case "scan": {
        if (conn.current) conn.disconnect();
        conn.expected = peer;
        if (id === "ble")
          sheet(
            "Connect by Bluetooth",
            "<p>One person taps Be visible. The other taps Search nearby. Allow Bluetooth to find and connect. Older Android phones may require location access for nearby devices.</p>" +
              btn("host", "Be visible", Radio, "primary") +
              btn("search", "Search nearby", Bluetooth),
          );
        if (id === "show") {
          sheet(
            "Creating code…",
            "<p>Allow local network access to find a route between phones.</p>",
          );
          await conn.pair();
        }
        if (id === "scan") scan(false);
        break;
      }
      case "roomFind":
      case "roomHost":
        sheet(
          "Bluetooth group",
          "<p>Keep the app open near the host or a relay. The host approves guests and can read all group texts.</p><p>Leaving clears this chat here. Others can keep copies. Capacity varies by phone, up to 15 people. Avoid emergency use.</p>" +
            btn(
              id === "roomHost" ? "startRoom" : "searchRoom",
              id === "roomHost" ? "Start hosting" : "Find groups",
              UsersRound,
              "primary",
            ),
        );
        break;
      case "startRoom": {
        conn.disconnect();
        const code = discoveryCode();
        enterRoom(true, code);
        await conn.bluetooth(true, code, true);
        break;
      }
      case "host":
      case "searchRoom":
      case "search": {
        joining = id === "searchRoom";
        if (joining) conn.disconnect();
        const code = discoveryCode();
        devices = [];
        sheet(
          id === "host"
            ? "Be visible"
            : joining
              ? "Nearby groups"
              : "Nearby phones",
          (id === "host"
            ? '<div class="digits">' +
              code +
              "</div><p>Ask them to select this temporary number in NearTalk.</p>"
            : "<p>Select the temporary number shown on the other phone.</p>") +
            '<small>Keep both apps open. Discovery stops after one minute.</small><div id="found"></div>' +
            btn("close", "Stop", X),
        );
        await conn.bluetooth(id === "host", code, joining);
        break;
      }
      case "reply":
        scan(true);
        break;
      case "camera": {
        const video = $<HTMLVideoElement>("video");
        video.hidden = false;
        try {
          await codes.scan(video, frames, read);
        } catch {
          codes.stop();
          video.hidden = true;
          toast("Camera unavailable. Allow access or paste the code below.");
        }
        break;
      }
      case "copy":
        try {
          await navigator.clipboard.writeText(parts.join("\n"));
          toast("Copied. Share only with the other phone.");
        } catch {
          $<HTMLTextAreaElement>("#code").select();
        }
        break;
      case "use":
        for (const line of $<HTMLTextAreaElement>("#paste")
          .value.trim()
          .split(/\s+/)) {
          if (!$("#paste")) break;
          read(line);
        }
        break;
      case "match":
        conn.pending?.accept();
        if (conn.pending)
          sheet(
            "Waiting for confirmation",
            "<p>Ask the other person to compare and confirm.</p>",
          );
        break;
      case "upgrade":
        sheet(
          "Connecting…",
          "<p>Stay on the same Wi-Fi. Bluetooth will keep your chat open.</p>",
        );
        await conn.pair(undefined, true);
        break;
      case "hot":
        sheet(
          "Local hotspot",
          "<p>Allow nearby Wi-Fi access so the other phone can join. Older phones may also ask for location.</p>" +
            btn("create", "Start hotspot", Radio, "primary"),
        );
        break;
      case "create": {
        try {
          const h = await radio.hotspot();
          const safe = (v: string) => v.replace(/[\\;,:"]/g, (c) => "\\" + c);
          hotspot =
            "WIFI:T:WPA;S:" + safe(h.ssid) + ";P:" + safe(h.password) + ";;";
          render();
          await act("join");
        } catch {
          dismiss();
          toast(
            "Hotspot unavailable. Try enabling location or joining an existing Wi-Fi network.",
          );
        }
        break;
      }
      case "join":
        sheet(
          "Join Wi-Fi",
          '<p>Use the other phone’s system camera to join. Then return to NearTalk.</p><canvas></canvas><small id="frame"></small>' +
            btn("continue", "Continue", ArrowRight, "primary") +
            btn("stopHot", "Stop hotspot", X),
        );
        codes.show($("canvas"), [hotspot], $("#frame"));
        break;
      case "continue":
        dismiss();
        if (peer) wifi();
        break;
      case "stopHot":
        await radio.stopHotspot();
        hotspot = "";
        dismiss();
        render();
        break;
      case "send": {
        const box = $<HTMLTextAreaElement>("#text"),
          text = box.value.trim();
        if (!text) return;
        box.value = "";
        box.style.height = "";
        box.focus();
        follow = true;
        try {
          await delivery.queue(peer, "text", text);
        } catch {
          box.value = text;
          toast("Couldn’t save. Check free space.");
        }
        break;
      }
      case "photo":
        if (active() || wifi()) picker.click();
        break;
      case "note":
        if (active() || wifi()) {
          if (
            !delivery.voice ||
            !document.createElement("audio").canPlayType("audio/wav")
          ) {
            toast("This device pair can’t play voice notes.");
            break;
          }
          sheet(
            "Voice note",
            "<p>Use the microphone to record up to 60 seconds. Listen before sending.</p>" +
              btn("record", "Record", Mic, "primary"),
          );
        }
        break;
      case "record": {
        sheet(
          "Recording",
          '<h2 id="time">0 / 60 s</h2>' +
            btn("stop", "Stop recording", Check, "primary") +
            btn("close", "Cancel", X),
        );
        const r = (recorder = new Recorder());
        try {
          await r.start(stopRecord);
          if (recorder === r)
            clock = setInterval(
              () =>
                ($("#time").textContent =
                  Math.floor(r.count / 16000) + " / 60 s"),
              500,
            );
        } catch {
          dismiss();
          toast("Allow microphone access or try another browser.");
        }
        break;
      }
      case "stop":
        stopRecord();
        break;
      case "share": {
        const b = preview!;
        follow = true;
        await delivery.queue(
          peer,
          b.type === "audio/wav" ? "voice" : "photo",
          "",
          b,
          b.type === "image/jpeg" ? await picture(b, 320) : undefined,
        );
        dismiss();
        break;
      }
      case "call":
        if (wifi())
          sheet(
            "Voice call",
            "<p>Use the microphone to talk. Keep NearTalk open on both phones.</p>" +
              btn("ring", "Start call", Phone, "primary"),
          );
        break;
      case "ring":
        calls.ring(active()!, conn.wifi!);
        break;
      case "accept":
        await calls.join(true);
        break;
      case "mute":
        calls.toggle();
        break;
      case "end":
        calls.end();
        break;
      case "play":
        calls.play();
        break;
      case "speaker": {
        const d = await (
          navigator.mediaDevices as MediaDevices & {
            selectAudioOutput(): Promise<MediaDeviceInfo>;
          }
        ).selectAudioOutput();
        await calls.output.setSinkId(d.deviceId);
        break;
      }
    }
  }
  document.addEventListener("click", (e) => {
    const id = (e.target as Element).closest("button")?.dataset.id;
    if (id)
      void act(id).catch(() =>
        toast("Couldn’t finish. Check permissions or storage and retry."),
      );
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && e.target === $("#text")) {
      if (!e.isComposing) {
        e.preventDefault();
        void act("send");
      }
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target === $("#text")) {
      const a = $("#text");
      a.style.height = "";
      a.style.height = a.scrollHeight + "px";
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (calls.state !== "idle") calls.end();
      if (recorder || $("video")) cancel();
      codes.stop();
    } else {
      void offline();
      if ($("canvas"))
        codes.show(
          $("canvas"),
          $("#title").textContent === "Join Wi-Fi" ? [hotspot] : parts,
          $("#frame"),
        );
    }
  });
  window.addEventListener("pagehide", () => {
    conn.disconnect();
    if (hotspot) void radio.stopHotspot();
  });
  render();
  void offline();
}
void start().catch(() => {
  main.innerHTML =
    "<section><h1>NearTalk</h1><p>Unable to open secure local storage. Use HTTPS, permit site data and check free space before reopening.</p></section>";
});
