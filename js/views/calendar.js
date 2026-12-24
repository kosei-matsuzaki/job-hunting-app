// ホームの右のカレンダーと、選んだ日の予定。マスには企業の名前を段階の色で出す。日を押すとホームの ?d= がその日になる

import { STAGES, WD } from "../config.js";
import { addDays, dayLabel, daysUntil, fmtDate, isoOf, isoToday, parseDate, today } from "../dates.js";
import { esc } from "../md.js";
import { allEvents, byWhen, isResult, onHome, stageOf } from "../model.js";
import { ICONS, shortName } from "../parts.js";
import { agendaRow, homeHref } from "./agenda.js";

// マスに出す名前の数。あふれたら「+2」
const MAX = 3;

// マスの中の名前: 段階の色で塗る。結果の連絡（相手の番）は斜線、済みは薄く
const mark = (e) => `stg-${stageOf(e.c, e).k}${isResult(e) ? " is-result" : ""}${e.done ? " done" : ""}`;

// ふだんは今週から5週間。前後に移ると1か月ずつ（URL の m）。選んだ日がその5週間に入らないときも、その月を出す
const WEEKS = 5;

function range(d, m) {
  const t = today();
  const from = addDays(t, -t.getDay());
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "";
  const month = /^\d{4}-\d{2}$/.test(m) ? m : sel && (sel < isoOf(from) || sel > isoOf(addDays(from, WEEKS * 7 - 1))) ? sel.slice(0, 7) : "";
  if (!month) return { sel, start: from, weeks: WEEKS, base: t, title: `${fmtDate(isoOf(from)).replace(/\(.\)$/, "")}〜${fmtDate(isoOf(addDays(from, WEEKS * 7 - 1))).replace(/\(.\)$/, "")}` };
  const first = parseDate(`${month}-01`);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return { sel, month, start: addDays(first, -first.getDay()), weeks: Math.ceil((first.getDay() + last.getDate()) / 7), base: first, title: `${first.getFullYear()}年${first.getMonth() + 1}月` };
}

export function calendarCard({ d = "", m = "", f = "" } = {}) {
  const { sel, month = "", start, weeks, base, title } = range(d, m);
  const byDate = new Map();
  for (const e of allEvents().filter((x) => x.date && onHome(x.c))) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const link = (day) => homeHref({ f, m: month, d: day });
  const monthLink = (n) => {
    const x = new Date(base.getFullYear(), base.getMonth() + n, 1);
    return homeHref({ f, m: isoOf(x).slice(0, 7) });
  };

  let html = `
    <div class="cal-head">
      <h2 class="cal-title">${title}</h2>
      ${month || sel ? `<a class="btn small" href="${homeHref({ f })}">今日</a>` : ""}
      <a class="icon-btn" href="${monthLink(month ? -1 : 0)}" aria-label="前の月">${ICONS.prev}</a>
      <a class="icon-btn" href="${monthLink(1)}" aria-label="次の月">${ICONS.next}</a>
    </div>
    <div class="cal" role="grid" aria-label="${title}">
      <div class="cal-row cal-wd" role="row">${[...WD].map((w) => `<span role="columnheader">${w}</span>`).join("")}</div>`;
  for (let w = 0; w < weeks; w++) {
    html += `<div class="cal-row" role="row">`;
    for (let k = 0; k < 7; k++) {
      const day = addDays(start, w * 7 + k);
      const iso = isoOf(day);
      // まだ済んでいないものを先に
      const evs = (byDate.get(iso) || []).sort((a, b) => !!a.done - !!b.done || byWhen(a, b));
      const cls = [month && !iso.startsWith(month) ? "out" : "", daysUntil(iso) < 0 ? "gone" : "", iso === isoToday() ? "today" : "", iso === sel ? "selected" : "", k === 0 || k === 6 ? "off" : ""].filter(Boolean).join(" ");
      // 月の変わり目が分かるように、1日と最初のマスには月も
      const num = day.getDate() === 1 || (!w && !k) ? `${day.getMonth() + 1}/${day.getDate()}` : day.getDate();
      const names = evs.slice(0, evs.length > MAX ? MAX - 1 : MAX);
      html += `<a role="gridcell" class="cal-cell ${cls}" href="${link(iso)}" aria-label="${esc(fmtDate(iso, true))} 予定${evs.length}件"${iso === sel ? ' aria-selected="true"' : ""}>
        <span class="cal-d">${num}</span>${names.map((e) => `<i class="${mark(e)}">${esc(shortName(e.c))}</i>`).join("")}${evs.length > names.length ? `<small>ほか${evs.length - names.length}</small>` : ""}</a>`;
    }
    html += `</div>`;
  }
  html += `</div>
    <p class="cal-legend">${STAGES.filter((x) => x.k !== "offer").map((x) => `<span><i class="stg-${x.k}"></i>${esc(x.label)}</span>`).join("")}<span><i class="stg-other is-result"></i>結果の連絡（相手の番）</span></p>`;

  // 選んだ日の予定。日を選んでいなければ出さない（今日の予定は左の一覧の先頭にある）。
  // 自分の番（締切・日程）を先に、結果の連絡（相手の番）をあとに
  if (!sel) return html;
  const dayEvents = (byDate.get(sel) || []).sort((a, b) => isResult(a) - isResult(b) || byWhen(a, b));
  html += `<section class="day-sheet">
    <h3 class="day-head">${esc(dayLabel(sel))}<a class="act" href="#/add/${sel}">${ICONS.plus}この日に追加</a></h3>
    ${dayEvents.length ? `<ul class="ag-list">${dayEvents.map((e) => agendaRow(e)).join("")}</ul>` : `<p class="hint">この日の予定はありません。</p>`}
  </section>`;
  return html;
}
