// หน้าเลือกตัวละครก่อนเริ่มเกม (1v1)
// 1) เลือกจำนวนตัวต่อฝั่ง 1–4  2) ฝั่ง A เลือก  3) ฝั่ง B เลือก  4) เริ่มเกม
// ทีมเดียวกันเลือกตัวซ้ำไม่ได้ (ผู้ใช้บอก 2569-12-11 · เดิม 2569-11-28 ให้ซ้ำได้) · อีกทีมเลือกตัวเดียวกันได้
// ออนไลน์: แต่ละคนเลือกเฉพาะฝั่งตัวเอง พร้อมกัน ไม่เห็นของอีกฝั่งจนเริ่มเกม
import { CHARACTERS, PLAYABLE } from "../data/characters";
import { KITS } from "../data/skills";
import type { Teams } from "../core/game";
import type { TeamId } from "../core/types";
import { ico } from "./icons";

export interface OnlinePick {
  team: TeamId;
  size: number;
  /** ปุ่มย้อนกลับ = ออกจากห้อง */
  onBack: () => void;
  /** 2v2: เลือกอย่างน้อยกี่ตัว (ไม่ใส่ = ต้องครบ size) */
  min?: number;
  /** 2v2: ห้ามเลือกตัวซ้ำ */
  unique?: boolean;
  /** ชื่อที่โชว์บนหัว เช่น "ผู้เล่น A2" */
  label?: string;
}

export class PickScreen {
  private size = 3;
  private step: "size" | TeamId = "size";
  private picks: Teams = { A: [], B: [] };
  /** 2v2: ตัวที่เพื่อนร่วมทีมเลือกไปแล้ว */
  private taken: string[] = [];

  /** เล่นกับบอต: เราเลือกฝั่ง A แล้วบอตสุ่มตัวฝั่ง B */
  vsBot = false;

  constructor(
    private root: HTMLElement,
    private onDone: (teams: Teams) => void,
    private online?: OnlinePick,
  ) {
    if (online) {
      this.size = online.size;
      this.step = online.team;
    }
    this.render();
  }

  private portrait(id: string, cls = "portrait"): string {
    const c = CHARACTERS[id];
    return `<div class="${cls}" style="background:${c.color}">
      ${c.art ? `<img src="${c.art}" alt="">` : `<span>${c.name.slice(0, 2)}</span>`}</div>`;
  }

  /** 2v2: อัปเดตตัวที่เพื่อนเลือก (ตัวที่เราเลือกซ้ำอยู่จะถูกเอาออก) */
  setTaken(ids: string[]): void {
    if (ids.join() === this.taken.join()) return;
    this.taken = ids;
    if (this.step !== "size") this.picks[this.step] = this.picks[this.step].filter((id) => !ids.includes(id));
    this.render();
  }

  refresh(): void {
    this.render();
  }

  private render(): void {
    if (this.step === "size") return this.renderSize();
    const team = this.step;
    const mine = this.picks[team];
    const full = mine.length >= this.size;
    const min = this.online?.min ?? this.size;
    const unique = true;

    this.root.innerHTML = `
      <div class="pick">
        <h1>เลือกตัวละคร · <span class="team-tag team-${team}">${this.online?.label ?? "ผู้เล่น"} ฝั่ง ${team}</span></h1>
        <p>${min < this.size ? `เลือก ${min}–${this.size} ตัว` : `เลือก ${this.size} ตัว`}</p>
        <div class="slots">
          ${Array.from({ length: this.size }, (_, i) =>
            mine[i]
              ? `<button class="slot filled" data-remove="${i}" title="เอาออก">${this.portrait(mine[i], "portrait sm")}<small>${CHARACTERS[mine[i]].name} ${ico("close")}</small></button>`
              : `<div class="slot empty">ว่าง</div>`,
          ).join("")}
        </div>
        ${team === "B" && !this.online ? `<p class="mini">ฝั่ง A เลือก: ${this.picks.A.map((id) => CHARACTERS[id].name).join(", ")}</p>` : ""}
        ${this.online?.unique ? `<p class="mini">เพื่อนร่วมทีมเลือก: ${this.taken.length ? this.taken.map((id) => CHARACTERS[id].name).join(", ") : "ยังไม่ได้ยืนยัน"}</p>` : ""}
        <div class="cards">
          ${PLAYABLE.map((c) => {
            const kit = KITS[c.id];
            const count = mine.filter((x) => x === c.id).length;
            const mate = this.taken.includes(c.id);
            return `
              <button class="char ${count ? "picked" : ""}" data-id="${c.id}" ${full || (unique && count) || mate ? "disabled" : ""} ${mate ? 'title="เพื่อนร่วมทีมเลือกแล้ว"' : ""}>
                ${mate ? `<div class="taken">เพื่อน</div>` : ""}
                ${count > 1 ? `<div class="taken">×${count}</div>` : ""}
                ${this.portrait(c.id)}
                <strong>${c.name}</strong>
                <small>${c.roles.join(", ")}</small>
                <div class="mini">HP ${c.hp} · ATK ${c.atk} · DEF ${c.def} · SPD ${c.spd} · ระยะ ${c.range}</div>
                ${kit ? `<div class="mini skills-list">P: ${kit.passive.name}<br>${kit.skills.map((s) => s.name).join(" / ")}</div>` : ""}
              </button>`;
          }).join("")}
        </div>
        <div class="pick-actions">
          <button id="back">${this.online ? "ออกจากห้อง" : "ย้อนกลับ"}</button>
          <button id="next" class="primary" ${mine.length >= min && mine.length <= this.size ? "" : "disabled"}>
            ${this.online ? "ยืนยันทีม" : this.vsBot ? "เริ่มเกม" : team === "A" ? "ยืนยัน → ให้ฝั่ง B เลือก" : "เริ่มเกม"}
          </button>
        </div>
      </div>`;

    this.root.querySelectorAll<HTMLButtonElement>(".char").forEach((btn) => {
      btn.onclick = () => {
        if (this.picks[team].length < this.size) this.picks[team] = [...mine, btn.dataset.id!];
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-remove]").forEach((btn) => {
      btn.onclick = () => {
        this.picks[team] = mine.filter((_, i) => i !== Number(btn.dataset.remove));
        this.render();
      };
    });
    this.root.querySelector<HTMLButtonElement>("#back")!.onclick = () => {
      if (this.online) return this.online.onBack();
      if (team === "B") {
        this.picks.B = [];
        this.step = "A";
      } else {
        this.picks.A = [];
        this.step = "size";
      }
      this.render();
    };
    this.root.querySelector<HTMLButtonElement>("#next")!.onclick = () => {
      if (this.online) this.onDone(this.picks);
      else if (team === "A" && this.vsBot) {
        // บอตสุ่มตัวไม่ซ้ำกัน
        const pool = PLAYABLE.map((c) => c.id).sort(() => Math.random() - 0.5);
        this.picks.B = pool.slice(0, this.size);
        this.onDone(this.picks);
      } else if (team === "A") {
        this.step = "B";
        this.render();
      } else this.onDone(this.picks);
    };
  }

  private renderSize(): void {
    this.root.innerHTML = `
      <div class="pick lobby">
        <h1>January sunshine</h1>
        <div class="lobby-grid">
          <section class="lobby-card">
            <h3>ฝั่งละกี่ตัว</h3>
            <div class="sizes">
              ${[1, 2, 3, 4].map((n) => `<button class="size ${n === this.size ? "picked" : ""}" data-n="${n}">${n}</button>`).join("")}
            </div>
            <button id="next" class="primary">${this.vsBot ? "เลือกตัว" : "ฝั่ง A เลือกตัว"}</button>
          </section>
        </div>
      </div>`;
    this.root.querySelectorAll<HTMLButtonElement>(".size").forEach((btn) => {
      btn.onclick = () => {
        this.size = Number(btn.dataset.n);
        this.render();
      };
    });
    this.root.querySelector<HTMLButtonElement>("#next")!.onclick = () => {
      this.step = "A";
      this.render();
    };
  }
}
