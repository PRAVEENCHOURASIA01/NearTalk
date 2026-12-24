import {
  createElement,
  ArrowLeft,
  ArrowUp,
  UsersRound,
  LockKeyhole,
  Check,
  X,
  type IconNode,
} from "lucide";
import type { Room } from "./room";
import type { Session } from "./protocol";

export function mountRoom(
  room: Room,
  main: HTMLElement,
  esc: (s: string) => string,
  btn: (id: string, text: string, i?: IconNode, style?: string) => string,
  leave: () => void,
) {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) =>
    main.querySelector<T>(sel)!;
  let channel = 0,
    panel = false,
    leaving = false;
  const drafts = new Map<number, string>();
  const unread = new Set<number>();
  let last = "";
  const bubbles = new Map<(typeof room.lines)[number], HTMLElement>();
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  main.innerHTML = `<div class="chat room">
  <header class="row">${btn("r-back", "Back", ArrowLeft, "round")}<b class="avatar" id="channelIcon"></b><div class="grow"><strong id="roomName"></strong><small id="roomStatus"></small></div>${btn("r-people", "Members", UsersRound, "round")}</header>
  <div id="notice" aria-live="polite"></div>
  <div id="thread" role="log" aria-label="Current conversation"></div>
  <div class="composer"><textarea rows="1" id="roomText" aria-label="Message" maxlength="500"></textarea>${btn("r-send", "Send", ArrowUp, "round primary")}</div></div>`;
  const box = $<HTMLTextAreaElement>("#roomText"),
    thread = $("#thread");
  function open(id: number) {
    drafts.set(channel, box.value);
    box.value = drafts.get(id) || "";
    channel = id;
    panel = false;
    unread.delete(id);
    thread.innerHTML = "";
    bubbles.clear();
    update();
  }
  function verify(s: Session, id: string) {
    if (!s.code) return "<p>Connecting…</p>";
    const comparison = s.code.slice(0, 5) + " " + s.code.slice(5);
    return `<div class="checkCode"><strong>${comparison}</strong><div class="row">${s.local ? "<small>Waiting for confirmation…</small>" : btn("r-yes-" + id + "-" + s.code, "Codes match", Check, "primary")}${btn("r-no-" + id + "-" + s.code, "Decline", X, "round danger")}</div></div>`;
  }
  function members() {
    return `<h2>Members · ${room.members.size}</h2><small>You are ${esc(room.label(room.me))}. Choose someone for a private text.</small>
    ${room.relayAllowed && room.toggleRelay ? btn("r-relay", room.relayCode ? "Stop relay · " + room.relayCode : "Extend range", UsersRound) + "<small>" + (room.relayError || (room.relayCode ? "Guests can join via this number. Compare codes with the original host. Keep this screen open." : "Experimental Bluetooth relay for two more phones. Uses additional battery.")) + "</small>" : ""}
    ${room.host ? btn("r-lock", room.locked ? "Allow new requests" : "Lock group", LockKeyhole) : ""}
    ${[...room.members.keys()]
      .filter((id) => id !== room.me)
      .map(
        (id) =>
          `<div class="row">${btn("r-dm-" + id, esc(room.label(id)) + (unread.has(id) ? " • New" : room.privateChats.get(id)?.code && !room.privateChats.get(id)?.ready ? " • Verify" : ""), LockKeyhole)}${room.host ? btn("r-remove-" + id, "Remove member " + id, X, "round danger") : ""}</div>`,
      )
      .join("")}
    ${btn("r-all", "Back to group", UsersRound, "plain")}`;
  }
  function update() {
    const privateChat = room.privateChats.get(channel);
    const waiting = [...room.connections].filter(
      ([, c]) => !!c.session.code && !c.session.ready,
    );
    const requests = [...room.privateChats].filter(
      ([id, s]) => id !== channel && !s.ready && s.code && !s.local,
    );
    const latest = room.lines.at(-1);
    if (latest && latest.id !== last) {
      if (channel !== latest.channel || panel) unread.add(latest.channel);
      last = latest.id;
    }
    if (!panel) unread.delete(channel);
    for (const id of unread) if (id && !room.members.has(id)) unread.delete(id);
    const mode = channel ? "private" : "group";
    if ($("#channelIcon").dataset.mode !== mode) {
      $("#channelIcon").dataset.mode = mode;
      $("#channelIcon").replaceChildren(
        createElement(channel ? LockKeyhole : UsersRound),
      );
      $(".chat").dataset.mode = mode;
    }
    $("#roomName").textContent = channel
      ? "Private · " + room.label(channel)
      : "Group " + (room.groupCode || room.code);
    $("#roomStatus").textContent = room.ended
      ? "Disconnected"
      : !room.me
        ? "Joining via Bluetooth…"
        : room.members.size +
          " online · " +
          (room.host ? (room.locked ? "Locked" : "Hosting") : "Bluetooth") +
          (channel && unread.has(0) ? " · New group text" : "");
    let info = "";
    let compose = false;
    if (leaving) {
      info =
        "<p>" +
        (room.host ? "End the group for everyone?" : "Leave this group?") +
        " This phone will discard the live conversation.</p>" +
        btn("r-exit", room.host ? "End group" : "Leave group", X, "danger") +
        btn("r-stay", "Stay");
    } else if (room.ended) {
      info =
        "<p>Group disconnected. Check Bluetooth permissions and stay near the host with NearTalk open. Rejoin to chat again. Missed messages won’t replay.</p>" +
        btn("r-exit", "Return home");
    } else if (room.recovering) {
      info =
        "<p>Reconnecting to the verified host… Stay nearby.</p>" +
        btn("r-exit", "Leave group");
    } else if (!room.me) {
      info = waiting.length
        ? "<p>Compare all ten characters with the host in person before joining.</p>" +
          verify(waiting[0][1].session, "g1")
        : "<p>Waiting for the host…</p>";
    } else if (panel) info = members();
    else if (channel) {
      if (!privateChat)
        info =
          "<p>Private chat closed. Nothing will be sent to the group.</p>" +
          btn("r-all", "Back to group");
      else if (!privateChat.ready)
        info =
          "<p>Compare with the person you selected. Confirm only if both codes match.</p>" +
          verify(privateChat, "p" + channel);
      else compose = true;
    } else {
      compose = room.members.size > 1;
      if (waiting.length)
        info =
          "<p>Compare in person. Approve only the matching code.</p>" +
          waiting.map(([id, c]) => verify(c.session, "g" + id)).join("");
      else if (!compose && room.locked)
        info = "<p>Group locked. Open Members to allow new requests.</p>";
      else if (!compose)
        info =
          "<p>Ask others to tap <b>Join group</b> and choose <b>" +
          room.code +
          "</b>. Keep this phone open and nearby.</p>";
      if (requests.length || unread.size)
        info += btn("r-people", "Private chats · New", LockKeyhole);
    }
    const notice = $("#notice");
    if (notice.innerHTML !== info) notice.innerHTML = info;
    notice.hidden = !info;
    $(".composer").hidden = !compose;
    box.placeholder = channel ? "Private message" : "Message everyone";
    const bottom =
      thread.scrollHeight - thread.scrollTop - thread.clientHeight < 90;
    if (!thread.firstElementChild)
      thread.innerHTML = '<small class="secure"></small>';
    const banner = channel
      ? privateChat?.ready
        ? "Private · End-to-end encrypted"
        : "Private chat"
      : "Visible to the host and everyone in this group";
    if (thread.firstElementChild!.textContent !== banner)
      thread.firstElementChild!.textContent = banner;
    const visible = new Set(room.lines.filter((l) => l.channel === channel));
    for (const [l, el] of bubbles)
      if (!visible.has(l)) {
        el.remove();
        bubbles.delete(l);
      }
    for (const l of visible) {
      let el = bubbles.get(l);
      if (!el) {
        el = document.createElement("article");
        if (l.from === room.me) el.className = "mine";
        el.innerHTML =
          (l.from === room.me || channel
            ? ""
            : '<small class="sender" style="--tone:' +
              [162, 245, 20, 330, 191][l.from % 5] +
              '">' +
              esc(l.author) +
              "</small>") +
          '<div class="bubble">' +
          esc(l.text) +
          "</div><small>" +
          time.format(l.time) +
          "<span></span></small>";
        thread.append(el);
        bubbles.set(l, el);
      }
      const state = el.querySelector("span")!;
      const label = l.state ? " · " + l.state : "";
      if (state.textContent !== label) state.textContent = label;
    }
    if (bottom) thread.scrollTop = thread.scrollHeight;
  }
  function act(action: string) {
    const [, kind, n, code] = action.split("-");
    if (kind === "exit") {
      leave();
      return;
    }
    if (kind === "back") {
      if (room.ended) {
        leave();
        return;
      }
      if (panel) panel = false;
      else if (channel) {
        open(0);
        return;
      } else leaving = !leaving;
    }
    if (kind === "stay") leaving = false;
    if (kind === "people" && room.me && !room.ended) {
      panel = !panel;
      leaving = false;
    }
    if (kind === "all") open(0);
    if (kind === "dm" && room.members.has(+n)) {
      if (!room.privateChats.has(+n)) room.privateSession(+n);
      open(+n);
    }
    if (
      kind === "remove" &&
      room.host &&
      confirm("Remove " + room.label(+n) + " from this group?")
    )
      void room.remove(+n);
    if (kind === "relay") room.toggleRelay?.();
    if (kind === "lock" && room.host) room.lock();
    if (kind === "yes" || kind === "no") {
      const s =
        n[0] === "p"
          ? room.privateChats.get(+n.slice(1))
          : room.connections.get(+n.slice(1))?.session;
      if (!s || s.code !== code || s.ready) return;
      if (kind === "no") s.close();
      else if (!s.local) s.accept();
    }
    if (kind === "send" && box.value.trim() && !$(".composer").hidden) {
      room.send(channel, box.value.trim());
      box.value = "";
      box.focus();
      thread.scrollTop = thread.scrollHeight;
    }
    update();
  }
  box.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      act("r-send");
    }
  };
  room.changed = update;
  update();
  return act;
}
