// หน้าแรก: เลือกเล่นจอเดียว หรือเล่นออนไลน์ (สร้างห้อง / ใส่รหัสห้อง)
import { MAX_TEAM_SIZE, type RoomInfo } from "../net/protocol";
import type { TeamId } from "../core/types";
import { ico } from "./icons";

export interface LobbyActions {
  onLocal: () => void;
  onCreate: (size: number) => void;
  onJoin: (code: string) => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderHome(root: HTMLElement, actions: LobbyActions, error = ""): void {
  let size = 3;
  const urlCode = new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine <span class="tag">beta</span></h1>
      <div class="lobby-grid">
        <section class="lobby-card">
          <h3>${ico("online")} เล่นออนไลน์</h3>
          <p class="mini">สร้างห้องแล้วส่งรหัสให้เพื่อน · คนสร้างห้องเป็นฝั่ง A</p>
          <div class="sizes">
            ${Array.from({ length: MAX_TEAM_SIZE }, (_, i) => i + 1)
              .map((n) => `<button class="size ${n === size ? "picked" : ""}" data-n="${n}">${n} ตัว</button>`).join("")}
          </div>
          <button id="create" class="primary">สร้างห้อง</button>
          <hr>
          <p class="mini">มีรหัสห้องจากเพื่อนแล้ว</p>
          <div class="join-row">
            <input id="code" maxlength="4" placeholder="รหัส 4 ตัว" value="${esc(urlCode)}" autocomplete="off">
            <button id="join" class="primary">เข้าห้อง</button>
          </div>
        </section>
        <section class="lobby-card">
          <h3>${ico("local")} เล่นจอเดียว</h3>
          <p class="mini">2 คนผลัดกันกดบนคอมเครื่องเดียว</p>
          <button id="local">เล่นจอเดียว</button>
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
  const code = root.querySelector<HTMLInputElement>("#code")!;
  const join = () => {
    const c = code.value.trim().toUpperCase();
    if (c.length === 4) actions.onJoin(c);
    else code.focus();
  };
  code.oninput = () => { code.value = code.value.toUpperCase(); };
  code.onkeydown = (e) => { if (e.key === "Enter") join(); };
  root.querySelector<HTMLButtonElement>("#join")!.onclick = join;
  root.querySelector<HTMLButtonElement>("#create")!.onclick = () => actions.onCreate(size);
  root.querySelector<HTMLButtonElement>("#local")!.onclick = actions.onLocal;
  if (urlCode) root.querySelector<HTMLButtonElement>("#join")!.focus();
}

/** หน้ารอ: รอเพื่อนเข้าห้อง / รอเพื่อนเลือกตัว / กำลังต่อ */
export function renderWaiting(root: HTMLElement, room: RoomInfo | null, team: TeamId | null, text: string, onLeave: () => void): void {
  const link = room ? `${location.origin}${location.pathname}?room=${room.code}` : "";
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine <span class="tag">ออนไลน์</span></h1>
      ${room ? `
        <p>รหัสห้อง</p>
        <div class="room-code">${room.code}</div>
        <div class="join-row">
          <input id="link" readonly value="${esc(link)}">
          <button id="copy">คัดลอกลิงก์</button>
        </div>
        <p>คุณคือ <span class="team-tag team-${team}">ฝั่ง ${team}</span> · ${room.size} ตัวต่อฝั่ง</p>` : ""}
      <p class="waiting"><span class="spinner"></span> ${esc(text)}</p>
      <div class="pick-actions center"><button id="leave">ออกจากห้อง</button></div>
    </div>`;
  root.querySelector<HTMLButtonElement>("#leave")!.onclick = onLeave;
  const copy = root.querySelector<HTMLButtonElement>("#copy");
  if (copy) {
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(link); copy.innerHTML = `คัดลอกแล้ว ${ico("check")}`; }
      catch { root.querySelector<HTMLInputElement>("#link")!.select(); }
    };
  }
}

export function renderFatal(root: HTMLElement, reason: string): void {
  root.innerHTML = `
    <div class="pick lobby">
      <h1>January sunshine</h1>
      <p class="lobby-error">${esc(reason)}</p>
      <div class="pick-actions center"><button id="home" class="primary">กลับหน้าแรก</button></div>
    </div>`;
  root.querySelector<HTMLButtonElement>("#home")!.onclick = () => { location.href = location.pathname; };
}
