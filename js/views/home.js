// 画面: ホーム（予定の一覧）。月の表示（カレンダー）はここから切り替える

import { dayLabel, daysUntil, fmtDate, remainText, today, urgency } from "../dates.js";
import { esc } from "../md.js";
import { byWhen, companyStatus, isEnded, isResult, isWaiting, liveEvents, nextEvent, pendingResult, resultEvent, sinceChecked } from "../model.js";
import { checkLine, statusTag } from "./companies.js";
import { KIND_SHORT, PAST_DAYS, WD } from "../config.js";
import { avatar, groupByDay, ICONS } from "../parts.js";
import { state, ui } from "../store.js";

const FILTERS = { "": "すべて", mine: "自分の番", wait: "結果待ち" };

// 一覧と月の切り替え（ホームとカレンダーで共通）
export const viewSwitch = (current) => `<nav class="view-switch" aria-label="表示">
  <a href="#/home"${current === "list" ? ' aria-current="page"' : ""}>${ICONS.list}一覧</a>
  <a href="#/calendar"${current === "month" ? ' aria-current="page"' : ""}>${ICONS.cal}月</a></nav>`;

// 予定の1行。自分の番（締切・日程）は墨のベタ、相手の番（結果の連絡）は破線と「結果待ち」の札
export function agendaRow(e, { date = false, next = false } = {}) {
  const n = daysUntil(e.date);
  const result = isResult(e);
  const kind = result ? "結果" : e.kind === "event" ? "日程" : "締切";
  const p = e.p || (e.c.programs.length === 1 ? e.c.programs[0] : null);
  const chips = [
    next ? '<span class="chip-next">次にやること</span>' : "",
    result ? '<span class="tag wait">結果待ち</span>' : "",
    p ? `<span class="tag ag-route">${esc(KIND_SHORT[p.kind] || p.kind)}</span>` : "",
    p && p.state === "todo" && p.step ? `<span class="tag step">${esc(p.step)}</span>` : "",
    p && p.state === "plan" ? '<span class="tag plan">応募前</span>' : "",
    e.tentative ? '<span class="tag tentative">目安</span>' : "",
  ].join("");
  return `
    <li class="ag-row is-${result ? "result" : e.kind === "event" ? "event" : "deadline"}${next ? " is-next" : ""}${n < 0 ? " is-late" : urgency(n) ? ` is-${urgency(n)}` : ""}">
      <div class="ag-when">${date ? `<span class="ag-date">${esc(fmtDate(e.date))}</span>` : ""}<span class="ag-time">${esc(e.time || "")}</span><span class="ag-kind">${kind}</span></div>
      <div class="ag-main">
        <a class="ag-co" href="#/c/${esc(e.c.slug)}${e.p ? `/${esc(e.p.id)}` : ""}">${avatar(e.c, "sm")}<span>${esc(e.c.name)}</span></a>
        <span class="ag-title">${esc(e.title)}</span>
        ${chips ? `<span class="ag-chips">${chips}</span>` : ""}
        ${e.start && daysUntil(e.start) > 0 ? `<span class="ag-sub">${esc(fmtDate(e.start))}${e.startTime ? ` ${esc(e.startTime)}` : ""} から受付</span>` : ""}
      </div>
      ${date ? `<span class="ag-left">${esc(remainText(n))}</span>` : ""}
      <button class="tick${result ? " is-result" : ""}" data-done="${esc(e.c.slug)}:${e.i}" aria-label="${esc(e.c.name)} ${esc(e.title)} を${result ? "連絡が来たので済みにする" : "済みにする"}">${ICONS.check}</button>
    </li>`;
}

// 選考ルート1行（日付のない自分の番・連絡日のない結果待ち）
const routeRow = (c, p, note) => `
  <li><a class="rt-row" href="#/c/${esc(c.slug)}/${esc(p.id)}">${avatar(c, "sm")}
    <span class="rt-body"><span class="rt-name">${esc(c.name)}</span>
      <span class="ag-chips"><span class="tag ag-route">${esc(KIND_SHORT[p.kind] || p.kind)}</span>${p.step ? `<span class="tag step">${esc(p.step)}</span>` : ""}</span></span>
    <span class="rt-note">${note}</span></a></li>`;

export function viewHome(query = new URLSearchParams()) {
  const t = today();
  const f = FILTERS[query.get("f")] ? query.get("f") : "";
  // 終了した企業（見送り・辞退・不合格）の予定は出さない
  const live = liveEvents();
  const ahead = live.filter((e) => daysUntil(e.date) >= 0).sort(byWhen);
  const mineAhead = ahead.filter((e) => !isResult(e));
  const waitAhead = ahead.filter(isResult);
  // 過ぎた予定（自分の番）と、予定日を過ぎた結果の連絡（メールを確かめる）
  const overdue = live.filter((e) => daysUntil(e.date) < 0 && daysUntil(e.date) >= -PAST_DAYS).sort(byWhen);
  const routes = state.companies.filter((c) => !isEnded(c)).flatMap((c) => c.programs.filter((p) => p.state === "todo").map((p) => ({ c, p })));
  // 選考中で自分の番なのに、これからの締切・日程がないルート
  const undated = routes.filter(({ c, p }) => !isWaiting(c, p) && !nextEvent(c, p.id));
  // 結果待ちで、連絡の予定日を入れていないルート
  const waitUndated = routes.filter(({ c, p }) => isWaiting(c, p) && !(pendingResult(c, p) || resultEvent(c, p.id)));
  const checks = state.companies
    .filter((c) => companyStatus(c).k === "check")
    .sort((a, b) => (sinceChecked(b) ?? 9999) - (sinceChecked(a) ?? 9999) || (b.priority || 0) - (a.priority || 0));

  const shown = f === "mine" ? mineAhead : f === "wait" ? waitAhead : ahead;
  const nMine = mineAhead.length + undated.length;
  const nWait = waitAhead.length + waitUndated.length;
  const chip = (k, n) => `<a class="chip" href="#/home${k ? `?f=${k}` : ""}"${k === f ? ' aria-current="true"' : ""}>${FILTERS[k]}${n != null ? `<span>${n}</span>` : ""}</a>`;

  let html = `
    <header class="page-head home-head">
      <h1 class="page-title">${t.getMonth() + 1}月${t.getDate()}日<span class="wd">${WD[t.getDay()]}曜日</span></h1>
      ${viewSwitch("list")}
    </header>
    <nav class="chips home-filter" aria-label="絞り込み">${chip("", null)}${chip("mine", nMine)}${chip("wait", nWait)}</nav>
    <div class="dash"><div class="dash-main">`;

  // 期限が過ぎた予定は1行に畳む。開くと一覧と「すべて済みにする」
  if (overdue.length && f !== "wait") {
    html += `<details class="overdue" id="overdue"><summary><b>${overdue.length}</b>件、期限が過ぎて済みになっていない予定があります</summary>
      <div class="overdue-body"><p class="hint">終わっていたら ✓ で済みにします。応募しないなら、企業ページでルートを「見送り」にします。</p>
      <ul class="ag-list">${overdue.map((e) => agendaRow(e, { date: true })).join("")}</ul>
      <button class="btn wide" data-done-all="${esc(overdue.map((e) => `${e.c.slug}:${e.i}`).join(","))}">${overdue.length}件をすべて済みにする</button></div></details>`;
  }

  if (undated.length && f !== "wait") {
    html += `<section class="home-sec undated"><h2 class="sec">日付のない自分の番<span class="count">${undated.length}</span></h2>
      <ul class="rt-list">${undated.map(({ c, p }) => routeRow(c, p, "締切・日程が未登録")).join("")}</ul></section>`;
  }

  // 予定の一覧: 今日から先を、日ごとに全部。最初の自分の予定に「次にやること」
  const firstMine = mineAhead[0];
  html += `<section class="home-sec agenda-sec"><h2 class="sec">${f === "wait" ? "結果の連絡" : "これからの予定"}<span class="count">${shown.length}</span></h2>`;
  if (shown.length) {
    let month = t.getMonth();
    for (const [iso, evs] of groupByDay(shown)) {
      const m = Number(iso.slice(5, 7)) - 1;
      if (m !== month) {
        month = m;
        html += `<p class="ag-month">${m + 1}月</p>`;
      }
      const n = daysUntil(iso);
      html += `<h3 class="ag-day${urgency(n) ? ` is-${urgency(n)}` : ""}"><span>${esc(dayLabel(iso))}</span><small>${n > 1 ? esc(remainText(n)) : ""}</small></h3>
        <ul class="ag-list">${evs.map((e) => agendaRow(e, { next: e === firstMine })).join("")}</ul>`;
    }
  } else {
    html += `<p class="empty-panel">${f === "wait" ? "連絡を待っている結果はありません。" : "これからの予定はありません。"}<br><a href="#/companies" data-goto-tab="plan">応募前の企業を見る</a></p>`;
  }
  html += `</section></div><div class="dash-side">`;

  if (waitUndated.length && f !== "mine") {
    html += `<section class="home-sec wait-undated"><h2 class="sec">連絡日が未登録の結果待ち<span class="count">${waitUndated.length}</span></h2>
      <p class="hint">企業ページで「1週間後」などを押すと、連絡の予定日が入ります。</p>
      <ul class="rt-list is-wait">${waitUndated.map(({ c, p }) => routeRow(c, p, "連絡日を入れる")).join("")}</ul></section>`;
  }

  if (checks.length && !f) {
    html += `<details class="home-sec fold" id="check-card"${ui.checksOpen ? " open" : ""}><summary>志望で選考がない企業<span class="count">${checks.length}</span></summary>
      <p class="hint">次の募集や早期選考の案内が出ていないか確かめて、「確認した」を押します。</p>
      <ul class="check-list">${checks.map((c) => `<li><a class="check-co" href="#/c/${esc(c.slug)}">${avatar(c)}<span class="co-name">${esc(c.name)}</span>${statusTag(c)}</a>${checkLine(c)}</li>`).join("")}</ul></details>`;
  }

  const todos = state.companies.filter((c) => c.todo.length && !isEnded(c));
  if (todos.length && f !== "wait") {
    const total = todos.reduce((n, c) => n + c.todo.length, 0);
    // 企業ページに行かなくても、ここで済みにできる
    html += `<details class="home-sec fold todos"${ui.todosOpen ? " open" : ""}><summary>やること<span class="count">${total}</span></summary><ul class="todo-groups">`;
    for (const c of todos) {
      html += `<li><a class="todo-co" href="#/c/${esc(c.slug)}">${avatar(c)}${esc(c.name)}</a><ul class="checklist todo-list">${c.todo
        .map((x) => `<li><label><input type="checkbox" data-todo-done="${esc(c.slug)}" value="${esc(x)}"><span class="ck-body"><span class="ck-title">${esc(x)}</span></span></label></li>`)
        .join("")}</ul></li>`;
    }
    html += `</ul></details>`;
  }
  return html + `</div></div><div class="fab-space"></div><a class="fab" href="#/add" aria-label="予定を追加">${ICONS.plus}</a>`;
}
