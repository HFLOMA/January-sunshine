// หน้าแรก: เลือกเล่นจอเดียว หรือเล่นออนไลน์ (สร้างห้อง / ใส่รหัสห้อง)
import { MAX_TEAM_SIZE, SEATS, teamOfSeat, type RoomInfo, type RoomMode, type SeatId } from "../net/protocol";
import { ico } from "./icons";

export interface LobbyActions {
  onLocal: () => void;
  onBot: () => void;
  onCreate: (size: number, mode: RoomMode) => void;
  onJoin: (code: string) => void;
  /** มีห้องที่ค้างไว้ (หลุด/ปิดแท็บ) → ปุ่มกลับเข้าห้องเดิม */
  onRejoin?: () => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderHome(root: HTMLElement, actions: LobbyActions, error = "", savedCode = ""): void {
  let size = 3;
  let mode: RoomMode = "1v1";
  const urlCode = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine <span class="tag">beta</span></h1>
      ${actions.onRejoin && savedCode ? `<div class="rejoin-bar"><span>มีเกมค้างอยู่ในห้อง <b>${esc(savedCode)}</b></span><button id="rejoin" class="primary">กลับเข้าห้องเดิม</button></div>` : ""}
      <div class="lobby-grid">
        <section class="lobby-card">
          <h3>ออนไลน์</h3>
          <div class="sizes modes">
            <button class="mode picked" data-mode="1v1">1v1</button>
            <button class="mode" data-mode="2v2">2v2 (4 คน)</button>
          </div>
          <p class="mini mode-2v2" hidden>ทีมละ 2 คน คุมคนละ 1–2 ตัว</p>
          <div class="sizes size-1v1">
            ${Array.from({ length: MAX_TEAM_SIZE }, (_, i) => i + 1)
              .map((n) => `<button class="size ${n === size ? "picked" : ""}" data-n="${n}">${n} ตัว</button>`)
              .join("")}
          </div>
          <button id="create" class="primary">สร้างห้อง</button>
          <hr>
          <p class="mini">มีรหัสห้องแล้ว</p>
          <div class="join-row">
            <input id="code" maxlength="4" placeholder="รหัส 4 ตัว" value="${esc(urlCode)}" autocomplete="off">
            <button id="join" class="primary">เข้าห้อง</button>
          </div>
        </section>
        <section class="lobby-card">
          <h3>จอเดียว</h3>
          <p class="mini">เครื่องเดียว ผลัดกันเล่น หรือสู้บอต</p>
          <button id="local" class="primary">2 คน</button>
          <button id="bot" class="primary">เล่นกับบอต</button>
        </section>
      </div>
      <p class="credits">ไอคอน: <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a>
        โดย Lorc, Delapouite, Skoll, Carl Olsen, Willdabeast, Zeromancer
        (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>)
        · <a href="https://lucide.dev" target="_blank" rel="noopener">Lucide</a> (ISC)</p>
      <p class="lobby-error">${esc(error)}</p>
    </div>`;

  const sizeBtns = root.querySelectorAll<HTMLButtonElement>(".size");
  sizeBtns.forEach((b) => {
    b.onclick = () => {
      size = Number(b.dataset.n);
      sizeBtns.forEach((x) => x.classList.toggle("picked", x === b));
    };
  });
  const modeBtns = root.querySelectorAll<HTMLButtonElement>(".mode");
  modeBtns.forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.mode as RoomMode;
      modeBtns.forEach((x) => x.classList.toggle("picked", x === b));
      root.querySelector<HTMLElement>(".size-1v1")!.hidden = mode === "2v2";
      root.querySelector<HTMLElement>(".mode-2v2")!.hidden = mode !== "2v2";
    };
  });
  const code = root.querySelector<HTMLInputElement>("#code")!;
  const join = () => {
    const c = code.value.trim().toUpperCase();
    if (c.length === 4) actions.onJoin(c);
    else code.focus();
  };
  code.oninput = () => {
    code.value = code.value.toUpperCase();
  };
  code.onkeydown = (e) => {
    if (e.key === "Enter") join();
  };
  root.querySelector<HTMLButtonElement>("#join")!.onclick = join;
  root.querySelector<HTMLButtonElement>("#create")!.onclick = () => actions.onCreate(size, mode);
  root.querySelector<HTMLButtonElement>("#local")!.onclick = actions.onLocal;
  const rejoin = root.querySelector<HTMLButtonElement>("#rejoin");
  if (rejoin && actions.onRejoin) rejoin.onclick = actions.onRejoin;
  root.querySelector<HTMLButtonElement>("#bot")!.onclick = actions.onBot;
  if (urlCode) root.querySelector<HTMLButtonElement>("#join")!.focus();
}

/** หน้ารอ: รอเพื่อนเข้าห้อง / รอเพื่อนเลือกตัว / กำลังต่อ */
export function renderWaiting(
  root: HTMLElement,
  room: RoomInfo | null,
  seat: SeatId | null,
  text: string,
  onLeave: () => void,
): void {
  const team = seat ? teamOfSeat(seat) : null;
  const seatList =
    room?.mode === "2v2"
      ? `<div class="seats">${SEATS["2v2"]
          .map((x) => {
            const p = room.players[x];
            return `<span class="team-tag team-${teamOfSeat(x)}">${x}${x === seat ? " (คุณ)" : ""} · ${p?.joined ? (p.picked ? "เลือกแล้ว" : "เข้าแล้ว") : "ว่าง"}</span>`;
          })
          .join(" ")}</div>`
      : "";
  const link = room ? `${location.origin}${location.pathname}?room=${room.code}` : "";
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine</h1>
      <div class="lobby-grid">
        <section class="lobby-card">
          <h3>${room ? `ห้อง ${room.mode === "2v2" ? "2v2" : `1v1 · ${room.size} ตัว`}` : "ออนไลน์"}</h3>
          ${
            room
              ? `
            <div class="room-code">${room.code}</div>
            <div class="join-row">
              <input id="link" readonly value="${esc(link)}">
              <button id="copy">คัดลอกลิงก์</button>
            </div>
            <p>คุณอยู่ <span class="team-tag team-${team}">${room.mode === "2v2" ? `${seat} · ฝั่ง ${team}` : `ฝั่ง ${team}`}</span></p>
            ${seatList}`
              : ""
          }
          <p class="mini"><span class="spinner"></span> ${esc(text)}</p>
        </section>
      </div>
      <div class="pick-actions center"><button id="leave">ออกจากห้อง</button></div>
    </div>`;
  root.querySelector<HTMLButtonElement>("#leave")!.onclick = onLeave;
  const copy = root.querySelector<HTMLButtonElement>("#copy");
  if (copy) {
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(link);
        copy.innerHTML = `คัดลอกแล้ว ${ico("check")}`;
      } catch {
        root.querySelector<HTMLInputElement>("#link")!.select();
      }
    };
  }
}

/** 2v2: เลือกฝั่งก่อนเข้าห้อง */
export function renderChooseSide(
  root: HTMLElement,
  room: RoomInfo,
  onPick: (team: "A" | "B") => void,
  onBack: () => void,
  error = "",
): void {
  const side = (team: "A" | "B") => {
    const seats = SEATS["2v2"].filter((s) => teamOfSeat(s) === team);
    const n = seats.filter((s) => room.players[s]?.joined).length;
    return `<button class="side-pick team-${team}" data-team="${team}" ${n >= seats.length ? "disabled" : ""}>
      <b>ฝั่ง ${team}</b><small>${n}/${seats.length} คน${n >= seats.length ? " · เต็ม" : ""}</small></button>`;
  };
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine <span class="tag">2v2</span></h1>
      <p>ห้อง <b>${esc(room.code)}</b> · เลือกฝั่งที่จะอยู่</p>
      <div class="sizes side-row">${side("A")}${side("B")}</div>
      <p class="lobby-error">${esc(error)}</p>
      <div class="pick-actions center"><button id="back">กลับหน้าแรก</button></div>
    </div>`;
  root.querySelectorAll<HTMLButtonElement>("[data-team]").forEach((b) => {
    b.onclick = () => onPick(b.dataset.team as "A" | "B");
  });
  root.querySelector<HTMLButtonElement>("#back")!.onclick = onBack;
}

export function renderFatal(root: HTMLElement, reason: string): void {
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine</h1>
      <p class="lobby-error">${esc(reason)}</p>
      <div class="pick-actions center"><button id="home" class="primary">กลับหน้าแรก</button></div>
    </div>`;
  root.querySelector<HTMLButtonElement>("#home")!.onclick = () => {
    location.href = location.pathname;
  };
}
