// หน้าจอตอนเล่น: เลย์เอาต์ตาม "UI game" ที่เพื่อนวาดใน Miro
//   ซ้าย  = HP/สเตตัส/ไอเทมทีมเรา · มินิแมพ · ปุ่ม Walk / Basic attack / Skill
//   กลาง  = จำนวนเทิร์น · กระดาน (กล้องตามตัวที่เลือก) · บัฟ/ดีบัฟ · Act's left
//   ขวา   = HP/สเตตัสศัตรู · Shop · Skill 1,2,3 · End turn
// คลิก = ทำตามโหมดที่เลือก · กดค้าง (hold) บนตัวละคร = ดูข้อมูล
import {
  attackableTargets, attackableTower, buyPlan, canDoAction, freeSpawnTiles, isPending, plantTiles, reachableTiles,
  shopBlocked, skillArea,
  skillBlocked, skillTargets, towerAt, unitAt,
} from "../core/game";
import { ITEMS, MAX_ITEM_SLOTS } from "../data/items";
import { hasStatus, inBounds, stats } from "../core/effects";
import { RULES, samePos } from "../core/rules";
import { LANE_NAMES } from "../data/map";
import { CHARACTERS } from "../data/characters";
import { KITS, findSkill } from "../data/skills";
import type { Transport } from "../transport/Transport";
import type { GameEvent, Pos, Status, TeamId, Unit } from "../core/types";
import { BoardView, type Highlights } from "./BoardView";
import type { BoardView3D } from "./BoardView3D";

const VIEW_KEY = "js-board-view";

type Mode = "walk" | "attack" | "skill" | "plant";

const STATUS_TEXT: Record<Status["kind"], string> = {
  stun: "💫 stun", slow: "🐌 ช้าลง", shield: "🛡️ โล่", goldStack: "🪙 god of gold",
  hiiroRapid: "⚡ ตีเร็ว ×2", pantyMark: "🩲 เครื่องหมาย", pangkoDominant: "🔆 dominant",
  pangkoAromatic: "🌀 aromatic", mesuMark: "🐍 กลิ่นเทวา", mesuFrenzy: "🩸 อสุรา: ตีปกติแรง ×2 + ดูดเลือด 100% · S1 พุ่ง 4 ช่อง",
  tripleNext: "🍺 ตี 3 ครั้งเทิร์นหน้า", regenLost: "💚 ฟื้นฟู", alcohol: "🍾 alcoholism",
  taunted: "😡 โดนยั่วยุ", unstoppable: "🗿 unstoppable", kayRage: "🔥 ล้างบาง",
  antiHeal: "🩹 ฟื้นเลือดลด 35%",
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class App {
  private board: BoardView;
  /** กระดาน 3D (โหลดทีหลัง) · 2D ยังวาดอยู่เสมอเพราะใช้ทำมินิแมพ */
  private board3d: BoardView3D | null = null;
  private use3d = localStorage.getItem(VIEW_KEY) !== "2d";
  private selectedUid: string | null = null;
  private inspectUid: string | null = null;
  private mode: Mode = "walk";
  /** สกิลที่กดเลือกไว้ (ยังไม่ใช้ จนกว่าจะกดยืนยัน) */
  private aimingSkill: string | null = null;
  /** ช่องเป้าที่เลือกไว้แล้ว (สกิลที่ต้องเล็ง) */
  private aimTarget: Pos | null = null;
  private camera: Pos | null = null;
  private message = "";
  /** ใช้ตรวจว่าตาเปลี่ยน (ฝั่ง/ตัวที่เล่น/รอบ) */
  private lastTurnKey = "";
  private holdTimer = 0;
  private held = false;
  /** ช่องที่เมาส์ชี้อยู่ / สกิลที่ชี้อยู่ (ไว้พรีวิวพื้นที่) */
  private hoverTile: Pos | null = null;
  private hoverSkill: string | null = null;
  private shopOpen = false;
  /** ทำหลังได้ผลคำสั่งที่ส่งไป (ออนไลน์ผลมาทีหลัง จอเดียวมาทันที) */
  private afterResult: (() => void) | null = null;
  /** ข้อความเพิ่มบนหัวจอ เช่น อีกฝั่งหลุด (ออนไลน์) */
  private notice = "";

  constructor(private transport: Transport) {
    this.board = new BoardView($<HTMLCanvasElement>("board"), $<HTMLCanvasElement>("minimap"), () => this.render());
    $("view-toggle").onclick = () => this.setView(!this.use3d);
    this.setView(this.use3d);

    // คลิก = ทำ action · กดค้าง = ดูข้อมูลตัวละคร (ใช้กับกระดานทั้ง 2D และ 3D)
    for (const canvas of [$<HTMLCanvasElement>("board"), $<HTMLCanvasElement>("board3d")]) {
    canvas.addEventListener("pointerdown", (e) => {
      this.held = false;
      this.holdTimer = window.setTimeout(() => {
        this.held = true;
        const tile = this.view().pickTile(e.clientX, e.clientY);
        const u = tile && unitAt(this.transport.getState(), tile);
        if (u) { this.inspectUid = u.uid; this.render(); }
      }, 450);
    });
    canvas.addEventListener("pointerup", (e) => {
      clearTimeout(this.holdTimer);
      if (!this.held) this.onClick(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointerleave", () => { clearTimeout(this.holdTimer); this.hoverTile = null; this.renderBoard(); });
    canvas.addEventListener("pointermove", (e) => {
      const t = this.view().pickTile(e.clientX, e.clientY);
      if (t?.x === this.hoverTile?.x && t?.y === this.hoverTile?.y) return;
      this.hoverTile = t;
      if (this.aimingSkill) this.renderBoard();
    });
    canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); this.cancelSkill(); });
    }
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") this.cancelSkill(); });

    $("minimap").addEventListener("click", (e) => {
      const p = this.board.pickMini(e.clientX, e.clientY);
      if (p) { this.camera = p; this.render(); }
    });
    $("end-turn").onclick = this.guard(() => this.endTurn());
    $("shop").onclick = this.guard(() => { this.shopOpen = !this.shopOpen; this.render(); });
    // ปุ่มที่กดแล้วไม่ค้างโฟกัส (กัน Enter/Space ค้างแล้วกดซ้ำรัว ๆ)
    document.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("#game button")) (document.activeElement as HTMLElement | null)?.blur();
    });

    transport.subscribe((_, events) => {
      this.playFx(events);
      const after = this.afterResult;
      this.afterResult = null;
      after?.();
      this.render();
    });
    transport.onError((reason) => { this.afterResult = null; this.message = reason; this.render(); });
    this.render();
  }

  // ---------- ตัวช่วย ----------

  private lastPress = 0;
  /** กันกดซ้ำ: กดได้ครั้งเดียวในช่วง 350ms และไม่รับการกดจากปุ่มคีย์บอร์ดค้าง */
  private guard(fn: () => void): (e: MouseEvent) => void {
    return (e) => {
      const now = performance.now();
      if (now - this.lastPress < 350) return;
      this.lastPress = now;
      (e.currentTarget as HTMLElement | null)?.blur();
      fn();
    };
  }

  private state() { return this.transport.getState(); }
  private viewer() { return this.transport.viewerTeam(); }
  private unit(uid: string | null) { return uid ? this.state().units.find((u) => u.uid === uid) : undefined; }
  private selected() { return this.unit(this.selectedUid); }
  private nameOf(u: Unit) { return CHARACTERS[u.defId].name; }

  /** ส่งคำสั่ง · after = ทำต่อเมื่อคำสั่งสำเร็จ (ตอนได้ state ใหม่) */
  private send(cmd: Parameters<Transport["send"]>[0], after?: () => void): void {
    this.message = "";
    this.afterResult = after ?? null;
    const err = this.transport.send(cmd);
    if (err) { this.afterResult = null; this.message = err; }
  }

  /** ส่งคำสั่งที่เป็น action แล้วปรับโหมดเมื่อได้ผล */
  private sendAction(cmd: Parameters<Transport["send"]>[0]): void {
    this.send(cmd, () => this.adjustMode());
    this.render();
  }

  /** หน้าจอนี้สั่งได้ไหม (จอเดียว = ได้เสมอ · ออนไลน์ = เฉพาะตาของเรา) */
  private myTurn(): boolean {
    const s = this.state();
    return !s.winner && s.activeTeam === this.viewer();
  }

  currentWinner(): TeamId | null {
    return this.state().winner;
  }

  /** เกมใหม่ในห้องเดิม: ล้างสิ่งที่ค้างจากเกมก่อน */
  resetView(): void {
    this.lastTurnKey = "";
    this.selectedUid = this.inspectUid = this.aimingSkill = null;
    this.aimTarget = this.camera = null;
    this.shopOpen = false;
    this.message = "";
    this.render();
  }

  /** กระดานที่ใช้คลิกอยู่ตอนนี้ */
  private view(): BoardView | BoardView3D {
    return this.use3d && this.board3d ? this.board3d : this.board;
  }

  private boards(): (BoardView | BoardView3D)[] {
    return this.use3d && this.board3d ? [this.board, this.board3d] : [this.board];
  }

  /** สลับกระดาน 2D / 3D (จำค่าไว้ในเครื่อง) */
  private setView(use3d: boolean): void {
    this.use3d = use3d;
    localStorage.setItem(VIEW_KEY, use3d ? "3d" : "2d");
    if (use3d && !this.board3d) {
      import("./BoardView3D")
        .then((m) => { this.board3d = new m.BoardView3D($<HTMLCanvasElement>("board3d"), () => this.renderBoard()); this.setView(this.use3d); })
        .catch((err) => { console.error(err); this.message = "เครื่องนี้เปิดกระดาน 3D ไม่ได้ ใช้ 2D แทน"; this.setView(false); });
    }
    const show3d = use3d && !!this.board3d;
    $("board").hidden = show3d;
    $("board3d").hidden = !show3d;
    $("view-toggle").textContent = use3d ? "▦ 2D" : "🧊 3D";
    this.renderBoard();
  }

  setNotice(html: string): void {
    this.notice = html;
    this.render();
  }

  private select(u: Unit): void {
    this.selectedUid = u.uid;
    this.aimingSkill = null;
    this.camera = null; // กล้องกลับมาตามตัวที่เลือก
    const s = this.state();
    this.mode = canDoAction(s, u, "move") ? "walk" : canDoAction(s, u, "attack") ? "attack" : "skill";
    if (u.awaitingDeploy) this.camera = s.towers[u.team as TeamId].pos;
  }

  /** ตัวแรกของฝั่งที่ถึงเทิร์น ที่ยังรอเลือกช่องเกิด */
  private nextToDeploy(): Unit | undefined {
    const s = this.state();
    return s.units.find((u) => isPending(s, u) && u.awaitingDeploy);
  }

  /** ตัวที่ต้องจบตา: ตัวที่กำลังเล่น > ตัวที่เลือก (ถ้ายังเล่นได้) > ตัวแรกที่ยังไม่ได้เล่น */
  private actingUnit(): Unit | undefined {
    const s = this.state();
    const sel = this.selected();
    return this.unit(s.activeUid) ?? (sel && isPending(s, sel) ? sel : s.units.find((u) => isPending(s, u)));
  }

  /** เริ่มเทิร์นใหม่: เลือกตัวแรกของฝั่งที่ถึงเทิร์นให้อัตโนมัติ */
  private onTurnChange(): void {
    const s = this.state();
    this.lastTurnKey = this.turnKey();
    this.inspectUid = null;
    if (!this.myTurn()) { this.selectedUid = null; this.camera = null; this.aimingSkill = null; this.shopOpen = false; return; }
    const first = this.nextToDeploy() ?? s.units.find((u) => isPending(s, u) && u.pos) ?? s.units.find((u) => isPending(s, u));
    if (first) this.select(first);
    else { this.selectedUid = null; this.camera = null; }
  }

  /** เล่นเอฟเฟกต์ตาม event ที่ได้จากกฎ */
  private playFx(events: GameEvent[]): void {
    const s = this.state();
    for (const e of events) {
      if (e.type === "skillCast") {
        const caster = this.unit(e.uid);
        this.boards().forEach((b) => b.flash(e.tiles, caster ? CHARACTERS[caster.defId].color : "#ff9f1c"));
      } else if (e.type === "damaged") {
        this.boards().forEach((b) => b.floatText(e.at, `${e.crit ? "💥" : "-"}${e.amount}`, e.crit ? "#f77f00" : "#d62828", e.crit ? 20 : 16));
      } else if (e.type === "healed") {
        this.boards().forEach((b) => b.floatText(e.at, `+${e.amount}`, "#2a9d8f"));
      } else if (e.type === "turnStarted") {
        for (const u of s.units) if (u.pos && u.team !== "N") this.boards().forEach((b) => b.floatText(u.pos!, "+1 💧", "#3a86ff", 13));
      } else if (e.type === "towerDamaged") {
        this.boards().forEach((b) => b.floatText(s.towers[e.team].pos, `-${e.amount}`, "#d62828"));
      }
    }
  }

  /** วาดเฉพาะกระดาน (ตอนเมาส์ขยับ ไม่ต้องสร้าง HTML ใหม่ทั้งหน้า) */
  private renderBoard(): void {
    const s = this.state();
    const sel = this.selected();
    const aim = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    const can = (k: "move" | "attack") => !!sel && canDoAction(s, sel, k);
    const skillTiles = sel && aim ? skillTargets(s, sel, aim) : [];

    // พรีวิว: เล็งอยู่ + ชี้ช่องที่ใช้ได้ → พื้นที่ที่จะโดน / ชี้ปุ่มสกิลแบบไม่ต้องเล็ง → พื้นที่ทันที
    let preview: Pos[] = [];
    const hoverOk = this.hoverTile && skillTiles.some((p) => samePos(p, this.hoverTile!));
    if (sel && aim && !aim.targets) {
      preview = skillArea(s, sel, aim); // สกิลไม่ต้องเล็ง: โชว์พื้นที่ทันทีที่กดเลือก
    } else if (sel && aim && (this.aimTarget || hoverOk)) {
      preview = skillArea(s, sel, aim, hoverOk && !this.aimTarget ? this.hoverTile! : this.aimTarget!);
    } else if (sel && this.hoverSkill) {
      const sk = findSkill(sel.defId, this.hoverSkill);
      if (sk && !sk.targets) preview = skillArea(s, sel, sk);
    }

    const hl: Highlights = {
      selected: sel,
      moves: sel && !aim && this.mode === "walk" && can("move") ? reachableTiles(s, sel) : [],
      targets: sel && !aim && this.mode === "attack" && can("attack") ? attackableTargets(s, sel) : [],
      tower: sel && !aim && this.mode === "attack" && can("attack") ? attackableTower(s, sel)?.team : undefined,
      skillTiles,
      spawnPick: sel?.awaitingDeploy && isPending(s, sel) ? freeSpawnTiles(s, s.activeTeam) : [],
      plantPick: sel && !aim && this.mode === "plant" ? plantTiles(s, sel) : [],
      attackRange: sel && !aim && this.mode === "attack" && can("attack") ? this.rangeTiles(sel) : [],
      preview,
      previewColor: sel ? CHARACTERS[sel.defId].color : undefined,
    };
    // ตาอีกฝั่ง: กล้องตามตัวที่อีกฝั่งกำลังเล่น
    const watch = this.myTurn() ? undefined : this.unit(s.activeUid)?.pos ?? undefined;
    const cam = this.camera ?? sel?.pos ?? watch ?? s.towers[this.viewer()].pos;
    this.board.render(s, this.viewer(), hl, cam);
    if (this.use3d) this.board3d?.render(s, this.viewer(), hl, cam);
  }

  // ---------- อินพุต ----------

  private onClick(clientX: number, clientY: number): void {
    const s = this.state();
    const tile = this.view().pickTile(clientX, clientY);
    if (!tile) return;
    const clicked = unitAt(s, tile);
    const sel = this.selected();
    this.message = "";

    if (!this.myTurn()) {
      // ไม่ใช่ตาเรา (ออนไลน์): คลิกได้แค่ดูข้อมูล
      if (clicked) this.inspectUid = clicked.uid;
      else if (!s.winner) this.message = `รอฝั่ง ${s.activeTeam} เล่น`;
      return this.render();
    }

    if (sel && this.aimingSkill) {
      // ยังไม่ใช้สกิล: แค่เลือกเป้า แล้วรอกดยืนยัน
      const skill = findSkill(sel.defId, this.aimingSkill)!;
      if (skill.targets && skillTargets(s, sel, skill).some((p) => samePos(p, tile))) {
        this.aimTarget = tile;
        this.message = "กด ✔ ใช้สกิล เพื่อยืนยัน";
      } else {
        this.message = skill.targets ? "เลือกช่องสีส้ม หรือกด ✖ ยกเลิก" : "กด ✔ ใช้สกิล หรือ ✖ ยกเลิก";
      }
      return this.render();
    }
    if (sel?.awaitingDeploy && isPending(s, sel)) {
      if (freeSpawnTiles(s, s.activeTeam).some((p) => samePos(p, tile))) {
        this.send({ type: "deploy", uid: sel.uid, at: tile }, () => this.select(this.unit(sel.uid)!));
      } else this.message = "เลือกช่องสีเขียวหน้าป้อม";
      return this.render();
    }
    if (sel && this.mode === "plant") {
      if (plantTiles(s, sel).some((p) => samePos(p, tile))) {
        return this.sendAction({ type: "plantSeed", uid: sel.uid, at: tile });
      }
    }
    if (clicked && clicked.team === s.activeTeam && this.myTurn()) { this.select(clicked); return this.render(); }

    if (sel && this.mode === "walk" && !clicked && reachableTiles(s, sel).some((p) => samePos(p, tile))) {
      return this.sendAction({ type: "move", uid: sel.uid, to: tile });
    }
    if (sel && this.mode === "attack") {
      const tower = towerAt(s, tile);
      if (tower && tower.team !== sel.team) return this.sendAction({ type: "attackTower", uid: sel.uid, tower: tower.team });
      if (clicked && attackableTargets(s, sel).includes(clicked)) return this.sendAction({ type: "attack", uid: sel.uid, targetUid: clicked.uid });
    }
    if (clicked) this.inspectUid = clicked.uid; // คลิกตัวอื่น = ดูข้อมูล
    this.render();
  }

  /** หลังทำ action: ถ้าโหมดเดิมทำต่อไม่ได้แล้ว เปลี่ยนไปโหมดที่ยังทำได้ */
  private adjustMode(): void {
    const s = this.state();
    const sel = this.selected();
    if (sel && sel.pos && !this.message) {
      const can = (m: Mode) => m === "plant" ? plantTiles(s, sel).length > 0 : canDoAction(s, sel, m === "walk" ? "move" : m);
      if (!can(this.mode)) this.mode = (["walk", "attack", "skill"] as Mode[]).find(can) ?? this.mode;
      // God:Generator เดินเสร็จ → เปิดโหมดวางเมล็ดให้เลย
      if (sel.defId === "godGenerator" && plantTiles(s, sel).length) this.mode = "plant";
    }
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.aimingSkill = null;
    this.message = "";
    this.render();
  }

  /** กดปุ่มสกิล = เลือกไว้ + โชว์พื้นที่ ยังไม่ใช้จริง (กดซ้ำ = ยกเลิก) */
  private onSkill(skillId: string): void {
    const sel = this.selected();
    if (!sel) return;
    this.mode = "skill";
    if (this.aimingSkill === skillId) return this.cancelSkill();
    const skill = findSkill(sel.defId, skillId)!;
    this.aimingSkill = skillId;
    this.aimTarget = null;
    this.message = skill.targets ? "แตะช่องสีส้มเพื่อเลือกเป้า แล้วกด ✔ ใช้สกิล" : "ดูพื้นที่สกิล แล้วกด ✔ ใช้สกิล";
    this.render();
  }

  private confirmSkill(): void {
    const sel = this.selected();
    const skill = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    if (!sel || !skill) return;
    if (skill.targets && !this.aimTarget) { this.message = "ยังไม่ได้เลือกเป้า"; return this.render(); }
    const cmd = { type: "skill" as const, uid: sel.uid, skillId: skill.id, target: this.aimTarget ?? undefined };
    this.aimingSkill = null;
    this.aimTarget = null;
    this.sendAction(cmd);
  }

  private cancelSkill(): void {
    if (!this.aimingSkill) return;
    this.aimingSkill = null;
    this.aimTarget = null;
    this.message = "";
    this.render();
  }

  private endTurn(): void {
    if (!this.myTurn()) return;
    this.aimingSkill = null;
    this.aimTarget = null;
    this.send({ type: "endTurn", uid: this.actingUnit()?.uid });
  }

  private turnKey(): string {
    const s = this.state();
    return `${s.turn}|${s.activeTeam}|${s.acted.length}`;
  }

  /** ช่องในระยะตีปกติ (นับแบบเดิน) */
  private rangeTiles(u: Unit): Pos[] {
    const s = this.state();
    const r = stats(u).range;
    const out: Pos[] = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const p = { x: u.pos!.x + dx, y: u.pos!.y + dy };
        if ((dx || dy) && Math.abs(dx) + Math.abs(dy) <= r && inBounds(s, p)) out.push(p);
      }
    return out;
  }

  // ---------- วาดหน้าจอ ----------

  private render(): void {
    const s = this.state();
    if (this.turnKey() !== this.lastTurnKey) this.onTurnChange();
    const viewer = this.viewer();
    const sel = this.selected();
    const can = (k: "move" | "attack") => !!sel && canDoAction(s, sel, k);
    this.renderBoard();

    const enemy: TeamId = viewer === "A" ? "B" : "A";
    $("turn").innerHTML = s.winner
      ? `<b>🏆 ฝั่ง ${s.winner} ชนะ</b>`
      : `<b>รอบที่ ${s.turn}</b> · <span class="team-tag team-${s.activeTeam}">ตาฝั่ง ${s.activeTeam}</span>
         ${this.actingUnit() ? `<small>▶ ${this.nameOf(this.actingUnit()!)}</small>` : ""}
         <small>ฆ่า ${s.kills[viewer]}/${RULES.killsToWin} · 💰${s.gold[viewer]}</small>`;
    $("turn").innerHTML += this.notice;

    $("team").innerHTML = `<h4>ทีมเรา (ฝั่ง ${viewer}) · ป้อม ${s.towers[viewer].hp}</h4>` +
      s.units.filter((u) => u.team === viewer).map((u) => this.hpRow(u, u.uid === this.selectedUid)).join("");
    $("enemy").innerHTML = `<h4>ศัตรู (ฝั่ง ${enemy}) · ป้อม ${s.towers[enemy].hp}</h4>` +
      s.units.filter((u) => u.team === enemy).map((u) => this.hpRow(u, u.uid === this.inspectUid)).join("") +
      this.inspectCard();
    $("team").querySelectorAll<HTMLElement>("[data-uid]").forEach((el) => {
      el.onclick = () => { const u = this.unit(el.dataset.uid!); if (u && (u.pos || u.awaitingDeploy) && u.team === s.activeTeam && this.myTurn()) { this.select(u); this.render(); } };
    });
    $("enemy").querySelectorAll<HTMLElement>("[data-uid]").forEach((el) => {
      el.onclick = () => { this.inspectUid = el.dataset.uid!; const u = this.unit(this.inspectUid); if (u?.pos) this.camera = u.pos; this.render(); };
    });

    $("unit").innerHTML = sel ? this.unitStats(sel) : `<small>เลือกตัวละคร</small>`;

    const btn = (m: Mode, label: string, ok: boolean) =>
      `<button class="act ${this.mode === m ? "on" : ""}" data-mode="${m}" ${ok ? "" : "disabled"}>${label}</button>`;
    $("actions").innerHTML =
      btn("walk", "Walk", can("move")) +
      btn("attack", "Basic attack", can("attack")) +
      btn("skill", "Skill", !!sel && isPending(s, sel) && !!sel.pos) +
      (sel?.defId === "godGenerator" ? btn("plant", `🌱 วางเมล็ด (${sel.stacks.seeds ?? 0})`, plantTiles(s, sel).length > 0) : "");
    const acting = this.actingUnit();
    $("end-turn").textContent = acting ? `จบตา: ${this.nameOf(acting)}` : "End turn";
    $("actions").querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((b) => {
      b.onclick = () => this.setMode(b.dataset.mode as Mode);
    });

    const aimSkill = sel && this.aimingSkill ? findSkill(sel.defId, this.aimingSkill) : undefined;
    $("confirm").innerHTML = aimSkill ? `
      <span>✨ <b>${aimSkill.name}</b>${aimSkill.targets ? (this.aimTarget ? " · เลือกเป้าแล้ว" : " · เลือกช่องสีส้ม") : ""}</span>
      <button id="skill-ok" class="primary" ${aimSkill.targets && !this.aimTarget ? "disabled" : ""}>✔ ใช้สกิล</button>
      <button id="skill-cancel">✖ ยกเลิก</button>` : "";
    $("confirm").hidden = !aimSkill;
    if (aimSkill) {
      $("skill-ok").onclick = () => this.confirmSkill();
      $("skill-cancel").onclick = () => this.cancelSkill();
    }

    $("buffs").innerHTML = sel && sel.statuses.length
      ? this.statusChips(sel)
      : `<small class="muted">ไม่มีบัฟ/ดีบัฟ</small>`;
    if (sel?.awaitingDeploy && sel.team === s.activeTeam) {
      $("buffs").innerHTML = `<span class="status deploy">📍 เลือกช่องสีเขียวหน้าป้อมเพื่อให้ ${this.nameOf(sel)} ลงกระดาน</span>`;
    }
    const left = sel ? RULES.actionsPerTurn - sel.actionsUsed.length : 0;
    $("acts").innerHTML = `Act's left: <b>${left}</b>${sel?.actionsUsed.length ? ` <small>(ใช้: ${sel.actionsUsed.join(", ")})</small>` : ""}`;
    // พลัง zuse (patch v0.2): กดใช้ได้ในตาของเรา ไม่เสีย action
    const charge = s.zuseCharge?.[viewer];
    if (charge != null && this.myTurn()) {
      $("acts").innerHTML += `<div class="zuse">⚡ พลัง zuse (ใช้ได้ถึงรอบ ${charge}) กันป้อม:
        ${LANE_NAMES.map((n, i) => `<button data-zuse="${i}">${n}</button>`).join("")}</div>`;
      $("acts").querySelectorAll<HTMLButtonElement>("[data-zuse]").forEach((b) => {
        b.onclick = () => { this.send({ type: "zuseShield", lane: Number(b.dataset.zuse) as 0 | 1 | 2 }); this.render(); };
      });
    }

    $("shop").classList.toggle("on", this.shopOpen);
    $<HTMLButtonElement>("shop").disabled = !sel;
    $("skills").innerHTML = !sel ? "" : this.shopOpen ? this.shopPanel(sel) : this.skillList(sel);
    $("skills").querySelectorAll<HTMLButtonElement>("[data-skill]").forEach((b) => {
      b.onclick = () => this.onSkill(b.dataset.skill!);
      b.onmouseenter = () => { this.hoverSkill = b.dataset.skill!; this.renderBoard(); };
      b.onmouseleave = () => { this.hoverSkill = null; this.renderBoard(); };
    });
    $("skills").querySelectorAll<HTMLButtonElement>("[data-buy]").forEach((b) => {
      b.onclick = () => { this.send({ type: "buy", uid: sel!.uid, itemId: b.dataset.buy! }); this.render(); };
    });
    $("skills").querySelectorAll<HTMLButtonElement>("[data-sell]").forEach((b) => {
      b.onclick = () => { this.send({ type: "sell", uid: sel!.uid, index: Number(b.dataset.sell) }); this.render(); };
    });
    $("msg").textContent = this.message;
    $<HTMLButtonElement>("end-turn").disabled = !this.myTurn();
    if (!this.myTurn() && !s.winner) $("end-turn").textContent = `ตาฝั่ง ${s.activeTeam}...`;

    $("log").innerHTML = s.log.slice(-8).map((l) => `<div>${l}</div>`).join("");
  }

  private hpRow(u: Unit, active: boolean): string {
    const def = CHARACTERS[u.defId];
    const pct = Math.max(0, (u.hp / u.maxHp) * 100);
    const s = this.state();
    const mark = s.activeUid === u.uid ? "▶ " : s.acted.includes(u.uid) ? "✓ " : "";
    const status = mark + (u.pos ? `${u.hp}/${u.maxHp}` : u.awaitingDeploy ? "📍 รอเลือกช่องเกิด" : `ตาย · เกิดใน ${u.respawnIn}`);
    return `
      <div class="hp-row ${active ? "active" : ""} ${u.pos ? "" : "dead"} ${s.acted.includes(u.uid) ? "done" : ""}" data-uid="${u.uid}" title="${s.acted.includes(u.uid) ? "เล่นไปแล้วในรอบนี้" : ""}">
        <div class="avatar" style="background:${def.color}">${def.art ? `<img src="${def.art}" alt="">` : def.name.slice(0, 2)}</div>
        <div class="hp-info">
          <div class="hp-name">${def.name} <small>${status}</small></div>
          <div class="hp-bar"><div style="width:${pct}%"></div></div>
        </div>
      </div>`;
  }

  private unitStats(u: Unit): string {
    const st = stats(u);
    const mana = u.team === this.viewer() ? u.mana : "?"; // มานาซ่อนจากคู่แข่ง
    const extra = [
      u.stacks.aura !== undefined && `aura ${u.stacks.aura}`,
      u.stacks.war !== undefined && `warmonger ${u.stacks.war}`,
    ].filter(Boolean).join(" · ");
    return `
      <h4>${this.nameOf(u)} <small>${CHARACTERS[u.defId].roles.join(", ")}</small></h4>
      <div class="stats">
        <span>ATK ${st.atk}${hasStatus(u, "mesuFrenzy") ? ` <b class="buffed" title="อสุราเขมือบเทพ">(ตีปกติ ${st.atk * 2})</b>` : ""}</span><span>DEF ${st.def}</span><span>SPD ${st.spd}</span>
        <span>ระยะ ${st.range}</span><span>มานา ${mana}</span>
      </div>
      ${extra ? `<small>${extra}</small>` : ""}
      <div class="items"><span>ไอเทม</span>${Array.from({ length: MAX_ITEM_SLOTS }, (_, i) => {
        const it = u.items[i] ? ITEMS[u.items[i]] : undefined;
        return it ? `<i class="full" title="${it.name}: ${it.desc}">${it.icon}</i>` : "<i></i>";
      }).join("")}</div>`;
  }

  private inspectCard(): string {
    const u = this.unit(this.inspectUid);
    if (!u || u.team === this.viewer()) return "";
    const def = CHARACTERS[u.defId];
    const st = stats(u);
    const kit = KITS[u.defId];
    return `
      <div class="inspect">
        <b>${def.name}</b> ${def.monster ? `<small>💰 ${def.monster.gold}</small>` : ""}
        <div class="stats"><span>ATK ${st.atk}</span><span>DEF ${st.def}</span><span>SPD ${st.spd}</span><span>ระยะ ${st.range}</span>${def.monster ? "" : "<span>มานา ?</span>"}</div>
        ${u.statuses.length ? `<div>${u.statuses.map((x) => `<span class="status">${STATUS_TEXT[x.kind]}</span>`).join("")}</div>` : ""}
        ${kit ? `<small>P: ${kit.passive.name} · ${kit.skills.map((x) => x.name).join(" / ")}</small>` : ""}
      </div>`;
  }

  /** หน้าร้านค้า (แทนที่รายการสกิลตอนเปิด Shop) */
  private shopPanel(u: Unit): string {
    const s = this.state();
    const why = shopBlocked(s, u);
    const gold = s.gold[u.team as TeamId];
    const group = (lv: 1 | 2 | 3) => Object.values(ITEMS).filter((it) => it.lv === lv).map((it) => {
      const plan = buyPlan(u, it.id);
      const full = plan.slotsAfter > MAX_ITEM_SLOTS;
      const reason = why ?? (full ? "ช่องไอเทมเต็ม" : gold < plan.cost ? "เงินไม่พอ" : "");
      const recipe = it.recipe.length ? `<small class="meta">ประกอบจาก: ${it.recipe.map((r) => ITEMS[r].name).join(" + ")}</small>` : "";
      return `<button class="shop-item" data-buy="${it.id}" ${reason ? "disabled" : ""} title="${reason}">
        <span class="icon">${it.icon}</span>
        <span><b>${it.name}</b> <small>💰${plan.cost}${plan.used.length ? " (ใช้ของที่มี)" : ""}</small><br><small>${it.desc}</small>${recipe}</span>
      </button>`;
    }).join("");
    const owned = u.items.length
      ? u.items.map((id, i) => `<button data-sell="${i}" ${why ? "disabled" : ""}>${ITEMS[id].icon} ${ITEMS[id].name} · ขาย +${Math.floor(ITEMS[id].price * 0.5)}</button>`).join("")
      : "<small>ยังไม่มีไอเทม</small>";
    return `
      <div class="shop">
        <div class="shop-head"><b>🛒 ร้านค้า</b> · ${this.nameOf(u)} · 💰${gold}</div>
        ${why ? `<p class="msg-inline">${why}</p>` : ""}
        <div class="owned">${owned}</div>
        <h5>Lv 1</h5>${group(1)}
        <h5>Lv 2</h5>${group(2)}
        <h5>Lv 3</h5>${group(3)}
      </div>`;
  }

  /** ป้ายสถานะ: ตัวเลขในวงเล็บ = เหลืออีกกี่เทิร์น · god of gold รวมเป็นชั้น */
  private statusChips(u: Unit): string {
    const turns = (t: number) => (t >= 99 ? "" : ` · เหลือ ${t} เทิร์น`);
    const gold = u.statuses.filter((x) => x.kind === "goldStack");
    const chips = u.statuses.filter((x) => x.kind !== "goldStack")
      .map((st) => `<span class="status">${STATUS_TEXT[st.kind]}${this.statusValue(st)}${turns(st.turns)}</span>`);
    if (gold.length) {
      chips.unshift(`<span class="status">🪙 god of gold ${gold.length} ชั้น (atk/def/spd +${gold.length})${turns(Math.max(...gold.map((g) => g.turns)))}</span>`);
    }
    return chips.join("");
  }

  private statusValue(st: Status): string {
    if (st.value === undefined || st.kind === "tripleNext") return "";
    return st.kind === "slow" ? ` ${Math.round(st.value * 100)}%` : ` ${st.value}`;
  }

  private skillList(u: Unit): string {
    const s = this.state();
    const kit = KITS[u.defId];
    if (!kit) return "";
    return `
      <div class="passive" title="${kit.passive.desc}">Passive: <b>${kit.passive.name}</b><br><small>${kit.passive.desc}</small></div>
      ${kit.skills.map((sk, i) => {
        const why = skillBlocked(s, u, sk);
        const cd = u.cooldowns[sk.id] ?? 0;
        return `<button data-skill="${sk.id}" class="skill ${this.aimingSkill === sk.id ? "aiming" : ""} ${this.mode === "skill" ? "" : "dim"}"
            ${why ? "disabled" : ""} title="${why ?? sk.desc}">
          <b>${["Skill 1", "Skill 2", "Skill 3 (Ult)"][i]} · ${sk.name}</b>
          <small>${sk.desc}</small>
          <small class="meta">มานา ${sk.mana} · cd ${sk.cooldown}${cd ? ` · ⏳ ${cd}` : ""}${sk.actions === 0 ? " · ไม่ใช้ act" : ""}${why ? ` · ${why}` : ""}</small>
        </button>`;
      }).join("")}`;
  }
}
