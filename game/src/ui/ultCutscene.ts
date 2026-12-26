import { withIcons } from "./icons";

export interface CutInfo {
  /** ชื่อตัวละคร */
  name: string;
  /** ชื่ออัลติ */
  skill: string;
  /** สีประจำตัว */
  color: string;
}

export const CUT_MS = 1500;

/**
 * คัตซีนตอนกดอัลติ: แถบดำบน-ล่าง + เส้นพุ่ง + คำว่า Ultimate ข้างตัวละคร (กล้องซูมทำใน BoardView3D.focusCut)
 * แตะจอ = ข้าม · เรียก onDone ครั้งเดียวเสมอ · คืนฟังก์ชันปิดก่อนเวลา
 */
export function playUltCutscene(info: CutInfo, onDone: () => void): () => void {
  const el = document.createElement("div");
  el.className = "ult-cut";
  el.style.setProperty("--c", info.color);
  el.innerHTML = `<div class="uc-lines"></div><div class="uc-bar top"></div><div class="uc-bar bot"></div>
    <div class="uc-text"><div class="uc-name"></div><div class="uc-ult">Ultimate</div><div class="uc-skill"></div></div>`;
  el.querySelector(".uc-name")!.textContent = info.name;
  el.querySelector(".uc-skill")!.innerHTML = withIcons(info.skill);
  document.body.appendChild(el);
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    el.classList.add("out");
    setTimeout(() => el.remove(), 200);
    onDone();
  };
  const timer = setTimeout(end, CUT_MS);
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); end(); });
  return end;
}
