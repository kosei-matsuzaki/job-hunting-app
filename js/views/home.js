// 画面: ホーム。左に、今日から先の予定を日ごとに全部。段階に付いた「やること」は、その選考の次の締切の行の中に出す。
// 右にカレンダーと、日付が決まっていないこと。狭い画面では、カレンダー（畳む）→ 予定 → 日付が決まっていないこと の順。
// 出すのは志望度が「受けたい」以上の企業だけ（model.js の onHome）

import { ENDED, PAST_DAYS, WD } from "../config.js";
import { daysUntil, parseDate, remainText, today, urgency } from "../dates.js";
import { esc } from "../md.js";
import { byWhen, companyStatus, flowIndex, hostOfTask, isResult, isUndated, isWaiting, isWanted, liveEvents, nextEvent, onHome, pendingResult, resultEvent, routeOfEvent, sinceChecked, stageOf } from "../model.js";
import { ICONS } from "../parts.js";
import { state, ui } from "../store.js";
import { agendaRow, coHead, homeHref, stageTag, taskList } from "./agenda.js";
import { calendarCard } from "./calendar.js";

const FILTERS = { "": "すべて", mine: "自分の番", wait: "結果待ち" };

// 日付が決まっていないことの1行。何が決まっていないかと、それを片付けるボタンを1つ
const ndRow = ({ c, p, cls = "", st, body, button = "" }) => `
  <li class="ag-row nd-row ${cls} stg-${st?.k || "other"}">
    <div class="ag-main">${coHead(c, p, st ? stageTag(st) : "")}${body}</div>
    ${button}
  </li>`;

const text = (s) => `<p class="ag-title">${esc(s)}</p>`;
const stepStage = (c, p) => (p.step ? stageOf(c, { title: p.step, program: p.id, step: p.step }) : null);

// やること（日付のない予定）を、添える予定ごとに分ける。hosted の鍵は「slug:予定の番号」、行き先のないものは loose
function splitTasks() {
  const hosted = new Map();
  const loose = [];
  // 見送り・辞退・不合格のルートのものは出さない
  for (const e of liveEvents().filter((x) => isUndated(x) && !ENDED.has(routeOfEvent(x.c, x)?.state))) {
    const host = hostOfTask(e.c, e);
    if (!host) loose.push(e);
    else hosted.set(`${e.c.slug}:${host.i}`, [...(hosted.get(`${e.c.slug}:${host.i}`) || []), e]);
  }
  return { hosted, loose };
}

function noDateItems(f, loose) {
  const routes = state.companies.filter(onHome).flatMap((c) => c.programs.filter((p) => p.state === "todo").map((p) => ({ c, p })));
  const items = [];
  if (f !== "wait") {
    // 予定のないルートのやること。同じルートのものは1行にまとめる
    const groups = new Map();
    for (const e of loose) {
      const k = `${e.c.slug}:${routeOfEvent(e.c, e)?.id || ""}:${stageOf(e.c, e).name}`;
      groups.set(k, [...(groups.get(k) || []), e]);
    }
    for (const es of groups.values()) {
      const c = es[0].c;
      const p = routeOfEvent(c, es[0]);
      items.push({ rank: p?.state === "todo" ? 0 : 1, html: ndRow({ c, p, cls: "is-task", st: stageOf(c, es[0]), body: taskList(c, es) }) });
    }
    // 選考中で自分の番なのに、これからの締切・日程も、やることもないルート
    const hasTask = (c, p) => loose.some((e) => e.c === c && routeOfEvent(c, e)?.id === p.id);
    for (const { c, p } of routes.filter(({ c, p }) => !isWaiting(c, p) && !nextEvent(c, p.id) && !hasTask(c, p))) {
      items.push({ rank: 0, html: ndRow({ c, p, st: stepStage(c, p), body: text("次の締切・日程が未登録"),
        button: `<button class="ag-act" data-modal="ev:${esc(c.slug)}:new~${esc(p.id)}~${Math.max(flowIndex(p), 0)}">日付を入れる</button>` }) });
    }
  }
  if (f !== "mine") {
    // 結果待ちで、連絡の予定日を入れていないルート
    for (const { c, p } of routes.filter(({ c, p }) => isWaiting(c, p) && !(pendingResult(c, p) || resultEvent(c, p.id)))) {
      items.push({ rank: 0, html: ndRow({ c, p, cls: "is-result", st: stepStage(c, p), body: text("結果の連絡日が未登録"),
        button: `<button class="ag-act" data-modal="result:${esc(c.slug)}:${esc(p.id)}">連絡日を入れる</button>` }) });
    }
  }
  if (f !== "wait") {
    // 受けたい以上の企業で、選考も予定もない: 次の募集・早期選考の案内を確かめる
    const checks = state.companies
      .filter((c) => isWanted(c) && companyStatus(c).k === "check")
      .sort((a, b) => (sinceChecked(b) ?? 9999) - (sinceChecked(a) ?? 9999) || (b.priority || 0) - (a.priority || 0));
    for (const c of checks) {
      const n = sinceChecked(c);
      items.push({ rank: 2, html: ndRow({ c, body: text(`次の募集が出ていないか確かめる（${n == null ? "まだ確認していない" : n === 0 ? "今日確認した" : `${n}日前に確認`}）`),
        button: `<button class="ag-act" data-checked="${esc(c.slug)}">確認した</button>` }) });
    }
  }
  return items.sort((a, b) => a.rank - b.rank).map((x) => x.html);
}

// 1日ぶん: 左に日付を大きく、右にその日の予定
function dayBlock(iso, evs, hosted) {
  const n = daysUntil(iso);
  const d = parseDate(iso);
  return `<section class="ag-day${n === 0 ? " is-today" : ""}${urgency(n) ? ` is-${urgency(n)}` : ""}">
    <h3 class="ag-date"><b>${d.getMonth() + 1}/${d.getDate()}</b><span>${WD[d.getDay()]}</span><em>${esc(remainText(n))}</em></h3>
    <ul class="ag-list">${evs.map((e) => agendaRow(e, { tasks: hosted.get(`${e.c.slug}:${e.i}`) || [] })).join("")}</ul></section>`;
}

export function viewHome(query = new URLSearchParams()) {
  const t = today();
  const f = FILTERS[query.get("f")] ? query.get("f") : "";
  const d = query.get("d") || "";
  const m = query.get("m") || "";
  // 様子見・志望度が未設定の企業と、終了した企業（見送り・辞退・不合格）の予定は出さない
  const live = liveEvents().filter((e) => e.date);
  const ahead = live.filter((e) => daysUntil(e.date) >= 0).sort(byWhen);
  const mineAhead = ahead.filter((e) => !isResult(e));
  const waitAhead = ahead.filter(isResult);
  // 過ぎた予定（自分の番）と、予定日を過ぎた結果の連絡（メールを確かめる）
  const overdue = live.filter((e) => daysUntil(e.date) < 0 && daysUntil(e.date) >= -PAST_DAYS).sort(byWhen);
  const { hosted, loose } = splitTasks();
  const noDate = noDateItems(f, loose);
  const counts = { mine: mineAhead.length + noDateItems("mine", loose).length, wait: waitAhead.length + noDateItems("wait", loose).length };
  const shown = f === "mine" ? mineAhead : f === "wait" ? waitAhead : ahead;
  const chip = (k) => `<a class="chip" href="${homeHref({ f: k, m, d })}"${k === f ? ' aria-current="true"' : ""}>${FILTERS[k]}${k ? `<span>${counts[k]}</span>` : ""}</a>`;

  // 期限が過ぎた予定は1行に畳む。開くと一覧と「すべて済みにする」
  const late = overdue.length && f !== "wait"
    ? `<details class="overdue" id="overdue"><summary><span>期限が過ぎた予定が${overdue.length}件残っています</span></summary>
        <div class="overdue-body"><p class="hint">終わったものは「状況」から済みにします。応募しないなら、そのルートを「見送り」にします。</p>
        <ul class="ag-list">${overdue.map((e) => agendaRow(e, { date: true })).join("")}</ul>
        <button class="btn" data-done-all="${esc(overdue.map((e) => `${e.c.slug}:${e.i}`).join(","))}">${overdue.length}件をすべて済みにする</button></div></details>`
    : "";

  // 予定の一覧: 今日から先を、日ごとに全部
  const days = new Map();
  for (const e of shown) days.set(e.date, [...(days.get(e.date) || []), e]);
  const agenda = shown.length
    ? [...days].map(([iso, evs]) => dayBlock(iso, evs, hosted)).join("")
    : `<p class="empty-panel">${f === "wait" ? "連絡を待っている結果はありません。" : "これからの予定はありません。"}<a class="btn" href="#/companies">企業一覧から次の応募先を選ぶ</a></p>`;

  // カレンダー。広い画面ではいつも開き、狭い画面では畳んで上に置く
  const wide = matchMedia("(min-width: 1200px)").matches;
  return `
    <header class="page-head home-head">
      <h1 class="page-title">${t.getMonth() + 1}月${t.getDate()}日<span class="wd">${WD[t.getDay()]}曜日</span></h1>
      <nav class="seg-links home-filter" aria-label="絞り込み">${chip("")}${chip("mine")}${chip("wait")}</nav>
      <a class="btn primary fab" href="#/add${d ? `/${esc(d)}` : ""}">${ICONS.plus}<span>予定を追加</span></a>
    </header>
    <div class="dash">
      <aside class="dash-side"><details class="cal-card" id="cal-card"${wide || ui.calOpen || m || d ? " open" : ""}><summary>${ICONS.cal}カレンダー</summary>${calendarCard({ d, m, f })}</details></aside>
      <div class="dash-main">${late}<section class="agenda-sec" aria-label="${f === "wait" ? "結果の連絡" : "これからの予定"}">${agenda}</section></div>
      ${noDate.length ? `<section class="nodate-sec"><h2 class="sec">日付が決まっていないこと<span class="count">${noDate.length}</span></h2><ul class="ag-list">${noDate.join("")}</ul></section>` : ""}
    </div>`;
}
