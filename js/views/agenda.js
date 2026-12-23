// 予定の1行（ホームの一覧・カレンダーの選んだ日で共通）と、ホームへのリンク

import { KIND_SHORT } from "../config.js";
import { daysUntil, fmtDate, remainText, urgency } from "../dates.js";
import { esc } from "../md.js";
import { isResult, routeOfEvent, stageOf } from "../model.js";
import { avatar } from "../parts.js";

// ホームのURL（絞り込み f と、カレンダーで選んだ日 d）
export function homeHref({ f = "", d = "" } = {}) {
  const q = new URLSearchParams();
  if (f) q.set("f", f);
  if (d) q.set("d", d);
  const s = q.toString();
  return `#/home${s ? `?${s}` : ""}`;
}

// 予定の状況を変えるボタン（済み・受けた・通過・不合格・編集は、押して開くシートで選ぶ）
export const actButton = (c, e, label = "状況") =>
  `<button class="ag-act" data-sheet="e:${esc(c.slug)}:${e.i}" aria-haspopup="dialog" aria-label="${esc(c.name)} ${esc(e.title)} の状況を変える">${esc(label)}</button>`;

// 段階に付いたやること（日付のない予定）はメモなので、済んだらチェックで消すだけ（元に戻すは知らせから）
export const memoCheck = (c, e) =>
  `<label class="memo-check" title="済んだら消す"><input type="checkbox" data-toggle="${esc(c.slug)}:${e.i}" aria-label="${esc(c.name)} ${esc(e.title)} を済みにする"></label>`;

// 段階の札。色は段階の種類で（応募・書類・テスト・面接・最終・説明会）
export const stageTag = (st, cls = "") => (st.name ? `<span class="stg stg-${st.k}${cls}">${esc(st.name)}</span>` : "");

// 予定の1行: 時刻と種類｜企業（ルートが複数ならその種類と、応募前ならその旨）・段階の札と題名｜状況のボタン。
// 左の線は段階の色。相手の番（結果の連絡）は破線
export function agendaRow(e, { date = false } = {}) {
  const c = e.c;
  const n = daysUntil(e.date);
  const result = isResult(e);
  const kind = e.done ? "済み" : result ? "結果" : e.kind === "event" ? "日程" : "締切";
  const p = routeOfEvent(c, e);
  const st = stageOf(c, e);
  const route = [p && c.programs.length > 1 ? KIND_SHORT[p.kind] || p.kind : "", p?.state === "plan" ? "応募前" : ""].filter(Boolean).join("・");
  const when = e.done ? "" : n < 0 ? " is-late" : urgency(n) ? ` is-${urgency(n)}` : "";
  return `
    <li class="ag-row is-${result ? "result" : e.kind === "event" ? "event" : "deadline"} stg-${st.k}${e.done ? " done" : ""}${when}">
      <div class="ag-when">${date ? `<span class="ag-date">${esc(fmtDate(e.date))}</span>` : ""}<span class="ag-time">${esc(e.time || "")}</span><span class="ag-kind">${kind}</span></div>
      <div class="ag-main">
        <span class="ag-head"><a class="ag-co" href="#/c/${esc(c.slug)}${p ? `/${esc(p.id)}` : ""}">${avatar(c, "sm")}<span>${esc(c.name)}</span></a>${route ? `<span class="ag-route">${esc(route)}</span>` : ""}</span>
        <span class="ag-title">${stageTag(st)}${esc(e.title)}</span>
        ${e.start && daysUntil(e.start) > 0 ? `<span class="ag-sub">${esc(fmtDate(e.start))}${e.startTime ? ` ${esc(e.startTime)}` : ""} から受付</span>` : ""}
      </div>
      ${date ? `<span class="ag-left">${esc(remainText(n))}</span>` : ""}
      ${actButton(c, e)}
    </li>`;
}
