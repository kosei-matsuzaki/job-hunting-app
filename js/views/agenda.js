// 予定の1行（ホームの一覧・カレンダーの選んだ日で共通）と、ホームへのリンク

import { daysUntil, fmtDate, remainText } from "../dates.js";
import { esc } from "../md.js";
import { isResult, routeOfEvent, stageOf } from "../model.js";
import { kindName } from "../parts.js";

// ホームのURL（絞り込み f、カレンダーに出す月 m、カレンダーで選んだ日 d）
export function homeHref({ f = "", m = "", d = "" } = {}) {
  const q = new URLSearchParams();
  if (f) q.set("f", f);
  if (m) q.set("m", m);
  if (d) q.set("d", d);
  const s = q.toString();
  return `#/home${s ? `?${s}` : ""}`;
}

// 予定の状況を変えるボタン（済み・受けた・通過・不合格・編集は、押して開くシートで選ぶ）
export const actButton = (c, e, label = "状況") =>
  `<button class="ag-act" data-sheet="e:${esc(c.slug)}:${e.i}" aria-haspopup="dialog" aria-label="${esc(c.name)} ${esc(e.title)} の状況を変える">${esc(label)}</button>`;

// 段階に付いたやること（日付のない予定）はメモなので、済んだらチェックで消すだけ（元に戻すは知らせから）
export const taskItem = (c, e) =>
  `<li class="task"><label><input type="checkbox" data-toggle="${esc(c.slug)}:${e.i}" aria-label="${esc(c.name)} ${esc(e.title)} を済みにする"><span>${esc(e.title)}</span></label></li>`;

export const taskList = (c, tasks) => (tasks.length ? `<ul class="tasks">${tasks.map((e) => taskItem(c, e)).join("")}</ul>` : "");

// 段階の札。色は段階の種類で（応募・書類・テスト・面接・最終・説明会）
export const stageTag = (st) => (st.name ? `<span class="stg stg-${st.k}">${esc(st.name)}</span>` : "");

// 企業名と、ルートが複数ならその種類、応募前ならその旨
export function coHead(c, p, tag = "") {
  const sub = [p && c.programs.length > 1 ? kindName(p) : "", p?.state === "plan" ? "応募前" : ""].filter(Boolean).join(" ");
  return `<p class="ag-head"><a class="ag-co" href="#/c/${esc(c.slug)}${p ? `/${esc(p.id)}` : ""}">${esc(c.name)}</a>${sub ? `<span class="ag-route">${esc(sub)}</span>` : ""}${tag}</p>`;
}

const kindText = (e) => (isResult(e) ? "までに連絡" : e.kind === "event" ? (e.time || e.startTime ? "" : "終日") : "締切");

// 時刻の書き方。同じ日の中の日程は「13:00〜18:00」、日をまたぐ日程は始まりの日を添える
function timeText(e) {
  if (e.kind === "event" && e.start && e.start < e.date) return `${fmtDate(e.start)}から`;
  if (e.kind === "event" && e.startTime && e.startTime !== e.time) return `${e.startTime}〜${e.time || ""}`;
  return e.time || "";
}

// 予定の1行: 左の帯が段階の色（結果の連絡は斜線）｜企業・段階の札・題名｜時刻と種類｜状況のボタン。下に、その選考のやること
export function agendaRow(e, { date = false, tasks = [] } = {}) {
  const c = e.c;
  const p = routeOfEvent(c, e);
  const st = stageOf(c, e);
  const kind = isResult(e) ? "result" : e.kind === "event" ? "event" : "deadline";
  const opens = kind === "deadline" && e.start && daysUntil(e.start) > 0;
  return `
    <li class="ag-row is-${kind} stg-${st.k}${e.done ? " done" : ""}">
      <div class="ag-main">
        ${coHead(c, p, stageTag(st))}
        <p class="ag-title">${esc(e.title)}</p>
        ${opens ? `<p class="ag-sub">${esc(fmtDate(e.start))}${e.startTime ? ` ${esc(e.startTime)}` : ""} から受付</p>` : ""}
      </div>
      <p class="ag-when">${date ? `<b>${esc(fmtDate(e.date))}</b><span>${esc(remainText(daysUntil(e.date)))}</span>` : `<b>${esc(timeText(e))}</b><span>${e.done ? "済み" : kindText(e)}</span>`}</p>
      ${actButton(c, e)}
      ${taskList(c, tasks)}
    </li>`;
}
