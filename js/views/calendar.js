// ホームの右の月のカレンダーと、選んだ日の予定。日を押すとホームの ?d= がその日になる

import { STAGES, WD } from "../config.js";
import { addDays, dayLabel, fmtDate, isoOf, isoToday, parseDate } from "../dates.js";
import { esc } from "../md.js";
import { allEvents, byWhen, isEnded, isResult, stageOf } from "../model.js";
import { ICONS } from "../parts.js";
import { agendaRow, homeHref } from "./agenda.js";

// 日の中の印: 段階の色。結果の連絡は枠だけ、済みは灰色
const mark = (e) => `stg-${stageOf(e.c, e).k}${isResult(e) ? " is-result" : ""}${e.done ? " done" : ""}`;

export function monthCard(sel, f = "") {
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(sel || "") ? sel : isoToday();
  const s = parseDate(selected);
  const y = s.getFullYear();
  const m = s.getMonth();
  const first = new Date(y, m, 1);
  const weeks = Math.ceil((first.getDay() + new Date(y, m + 1, 0).getDate()) / 7);
  const start = addDays(first, -first.getDay());
  const byDate = new Map();
  for (const e of allEvents().filter((x) => x.date && !isEnded(x.c))) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const link = (d) => homeHref({ f, d });

  let html = `
    <div class="cal-head">
      <a class="icon-btn" href="${link(isoOf(new Date(y, m - 1, 1)))}" aria-label="前の月">‹</a>
      <h2 class="cal-title">${y}年${m + 1}月</h2>
      <a class="icon-btn" href="${link(isoOf(new Date(y, m + 1, 1)))}" aria-label="次の月">›</a>
      ${selected !== isoToday() ? `<a class="btn small" href="${link("")}">今日</a>` : ""}
    </div>
    <div class="cal" role="grid" aria-label="${y}年${m + 1}月">
      <div class="cal-row cal-wd" role="row">${[...WD].map((w, i) => `<span role="columnheader" class="${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</span>`).join("")}</div>`;
  for (let w = 0; w < weeks; w++) {
    html += `<div class="cal-row" role="row">`;
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d);
      const iso = isoOf(day);
      const evs = (byDate.get(iso) || []).sort(byWhen);
      const cls = [day.getMonth() !== m ? "out" : "", iso === isoToday() ? "today" : "", iso === selected ? "selected" : "", d === 0 ? "sun" : d === 6 ? "sat" : ""].join(" ");
      html += `<a role="gridcell" class="cal-cell ${cls}" href="${link(iso)}" aria-label="${esc(fmtDate(iso, true))} 予定${evs.length}件"${iso === selected ? ' aria-selected="true"' : ""}>
        <span class="cal-d">${day.getDate()}</span><span class="cal-dots">${evs.slice(0, 4).map((e) => `<i class="${mark(e)}"></i>`).join("")}${evs.length > 4 ? "<b>+</b>" : ""}</span></a>`;
    }
    html += `</div>`;
  }
  html += `</div>
    <p class="cal-legend">${STAGES.filter((x) => x.k !== "offer").map((x) => `<span><i class="stg-${x.k}"></i>${esc(x.label)}</span>`).join("")}<span><i class="stg-other is-result"></i>結果の連絡</span></p>`;

  // 選んだ日の予定。自分の番（締切・日程）を先に、結果の連絡（相手の番）をあとに
  const dayEvents = (byDate.get(selected) || []).sort((a, b) => isResult(a) - isResult(b) || byWhen(a, b));
  html += `<section class="day-sheet">
    <h3 class="day-head">${esc(dayLabel(selected))}<span class="count">${dayEvents.length}</span></h3>
    ${dayEvents.length ? `<ul class="ag-list">${dayEvents.map((e) => agendaRow(e)).join("")}</ul>` : `<p class="hint">この日の予定はありません。</p>`}
    <a class="act" href="#/add/${selected}">${ICONS.plus}この日に予定を追加</a>
  </section>`;
  return html;
}
