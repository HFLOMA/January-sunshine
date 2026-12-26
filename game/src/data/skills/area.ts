// ตัวช่วยเลือกช่อง/เป้าที่สกิลหลายตัวใช้ร่วมกัน
import { cheb, inBounds, isFree, occupies, unitsInArea } from "../../core/effects";
import type { Pos, TeamId, Zone } from "../../core/types";
import { isWalkable } from "../map";
import type { SkillCtx } from "./kit";

/** ทุกตัวที่ไม่ใช่ฝั่งเรา (ศัตรู + มอนสเตอร์ป่า) ในพื้นที่ */
export const enemiesIn = (ctx: SkillCtx, center: Pos, r: number) =>
  unitsInArea(ctx.state, center, r).filter((u) => u.team !== ctx.unit.team);

// หมายเหตุ: บอร์ดเขียนว่า "ด้านหน้า" แต่เพื่อนยืนยันว่าจริง ๆ คือ "รอบตัว" (เลือกทิศ/จุดเองได้)
/** ช่องติดตัว 4 ทิศ = ใช้เลือกทิศของสกิลแบบลำแสง */
export function dirTiles(ctx: SkillCtx): Pos[] {
  const me = ctx.unit.pos!;
  return [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]
    .map(([dx, dy]) => ({ x: me.x + dx, y: me.y + dy }))
    .filter((p) => inBounds(ctx.state, p));
}

/** จุดศูนย์กลางที่เลือกได้ ห่างจากตัวไม่เกิน n ช่อง (นับแบบเดิน ขึ้นลงซ้ายขวา) */
export function pointsWithin(ctx: SkillCtx, n: number): Pos[] {
  const me = ctx.unit.pos!;
  return tilesWithin(ctx, n, (p) => Math.abs(p.x - me.x) + Math.abs(p.y - me.y) <= n);
}

export function addZone(ctx: SkillCtx, z: Omit<Zone, "id" | "team" | "ownerUid">): void {
  ctx.state.zones.push({ ...z, id: ctx.state.nextZoneId++, team: ctx.unit.team as TeamId, ownerUid: ctx.unit.uid });
}

export function tilesWithin(ctx: SkillCtx, r: number, filter: (p: Pos) => boolean): Pos[] {
  const out: Pos[] = [];
  const c = ctx.unit.pos!;
  for (let y = c.y - r; y <= c.y + r; y++)
    for (let x = c.x - r; x <= c.x + r; x++) {
      const p = { x, y };
      if (inBounds(ctx.state, p) && !(x === c.x && y === c.y) && filter(p)) out.push(p);
    }
  return out;
}

export const enemyTiles = (ctx: SkillCtx, r: number) => enemiesIn(ctx, ctx.unit.pos!, r).map((u) => u.pos!);

/** สี่เหลี่ยมรอบจุด (r=1 → 3×3, r=2 → 5×5, r=3 → 7×7) */
export function square(ctx: SkillCtx, c: Pos, r: number): Pos[] {
  const out: Pos[] = [];
  for (let y = c.y - r; y <= c.y + r; y++)
    for (let x = c.x - r; x <= c.x + r; x++) if (inBounds(ctx.state, { x, y })) out.push({ x, y });
  return out;
}

/** เฉพาะช่องขอบนอกสุดของสี่เหลี่ยม */
export const ringTiles = (ctx: SkillCtx, c: Pos, r: number): Pos[] => square(ctx, c, r).filter((p) => cheb(p, c) === r);

/** ลำแสงไปทางช่อง dir (ช่องติดตัว) กว้าง 2 ช่อง (แนวตัวเอง + ข้าง ๆ) ยาว len ช่อง */
export function beam(ctx: SkillCtx, dir: Pos, len: number): Pos[] {
  const me = ctx.unit.pos!;
  const dx = Math.sign(dir.x - me.x);
  const dy = Math.sign(dir.y - me.y);
  // แถวขนาน: ถ้ายิงแนวตั้ง กว้างไปทางขวา/ซ้าย · ถ้ายิงแนวนอน กว้างไปทางล่าง/บน
  const side =
    dx === 0 ? { x: me.x + 1 < ctx.state.width ? 1 : -1, y: 0 } : { x: 0, y: me.y + 1 < ctx.state.height ? 1 : -1 };
  const out: Pos[] = [];
  for (let i = 1; i <= len; i++)
    for (const w of [0, 1]) {
      const p = { x: me.x + dx * i + side.x * w, y: me.y + dy * i + side.y * w };
      if (inBounds(ctx.state, p)) out.push(p);
    }
  return out;
}

export const inTiles = (tiles: Pos[], p: Pos) => tiles.some((q) => q.x === p.x && q.y === p.y);

/** เส้นตรงจากตัวเองถึงเป้า (รวมเป้า) */
export function line(ctx: SkillCtx, to: Pos): Pos[] {
  const me = ctx.unit.pos!;
  const dx = Math.sign(to.x - me.x);
  const dy = Math.sign(to.y - me.y);
  const out: Pos[] = [];
  for (let p = { x: me.x + dx, y: me.y + dy }; ; p = { x: p.x + dx, y: p.y + dy }) {
    out.push(p);
    if ((p.x === to.x && p.y === to.y) || out.length > 20) break;
  }
  return out;
}

export const unitOn = (ctx: SkillCtx, p: Pos) => ctx.state.units.find((u) => occupies(u, p));

/** ช่องว่างข้าง ๆ เป้าที่ใกล้ตัวเราที่สุด */
export function landingNear(ctx: SkillCtx, target: Pos): Pos | undefined {
  const me = ctx.unit.pos!;
  const around: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const p = { x: target.x + dx, y: target.y + dy };
      if ((dx || dy) && (isFree(ctx.state, p) || (p.x === me.x && p.y === me.y))) around.push(p);
    }
  return around.sort((a, b) => cheb(a, me) - cheb(b, me))[0];
}

/** ช่องที่พุ่งไปลงได้ 4 ทิศ ไม่เกิน n ช่อง · patch v0.4: ทะลุตัวละครได้ แต่ห้ามลงทับ · น้ำ/ป้อมยังกั้น */
export function dashTiles(ctx: SkillCtx, n: number): Pos[] {
  const me = ctx.unit.pos!;
  const out: Pos[] = [];
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ])
    for (let i = 1; i <= n; i++) {
      const p = { x: me.x + dx * i, y: me.y + dy * i };
      if (isFree(ctx.state, p)) out.push(p);
      else if (!isWalkable(p) || !unitOn(ctx, p)) break;
    }
  return out;
}
