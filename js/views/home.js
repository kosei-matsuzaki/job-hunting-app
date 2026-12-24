// 画面: ホーム。左に、期限が過ぎた予定（1行に畳む）・日付が決まっていないこと・これからの予定（今日から先を日ごとに全部）。
// 出すのは志望度が「受けたい」以上の企業だけ（model.js の onHome）。右に月のカレンダーと選んだ日の予定（狭い画面では上に畳む）

import { ENDED, KIND_SHORT, PAST_DAYS, WD } from "../config.js";
import { dayLabel, daysUntil, remainText, today, urgency } from "../dates.js";
import { esc } from "../md.js";
import { byWhen, companyStatus, flowIndex, isResult, isUndated, isWaiting, isWanted, liveEvents, nextEvent, onHome, pendingResult, resultEvent, routeOfEvent, sinceChecked, stageOf } from "../model.js";
import { avatar, ICONS } from "../parts.js";
import { state, ui } from "../store.js";
import { agendaRow, homeHref, memoCheck, stageTag } from "./agenda.js";
import { monthCard } from "./calendar.js";

const FILTERS = { "": "すべて", mine: "自分の番", wait: "結果待ち" };

// 日付が決まっていないことは、最初の数件だけ見せて残りは畳む
const SHOW = 6;

// 日付が決まっていないことの1行。左に何が決まっていないか、右にそれを片付けるボタンを1つ
const ndRow = ({ c, p, label, cls = "", st, title, button }) => `
  <li class="ag-row nd-row ${cls} stg-${st?.k || "other"}">
    <div class="ag-when"><span class="ag-kind">${label}</span></div>
    <div class="ag-main">
      <span class="ag-head"><a class="ag-co" href="#/c/${esc(c.slug)}${p ? `/${esc(p.id)}` : ""}">${avatar(c, "sm")}<span>${esc(c.name)}</span></a>${p && c.programs.length > 1 ? `<span class="ag-route">${esc(KIND_SHORT[p.kind] || p.kind)}${p.state === "plan" ? "・応募前" : ""}</span>` : ""}</span>
      <span class="ag-title">${st ? stageTag(st) : ""}${esc(title)}</span>
    </div>
    ${button}
  </li>`;

const stepStage = (c, p) => (p.step ? stageOf(c, { title: p.step, program: p.id, step: p.step }) : null);

function noDateItems(f) {
  const live = liveEvents();
  // 段階に付いた「やること」（日付のない予定）。見送り・辞退・不合格のルートのものは出さない
  const tasks = live.filter((e) => isUndated(e) && !ENDED.has(routeOfEvent(e.c, e)?.state));
  const routes = state.companies.filter(onHome).flatMap((c) => c.programs.filter((p) => p.state === "todo").map((p) => ({ c, p })));
  const hasTask = (c, p) => tasks.some((e) => e.c === c && routeOfEvent(c, e)?.id === p.id);
  const items = [];
  if (f !== "wait") {
    for (const e of tasks) {
      const p = routeOfEvent(e.c, e);
      items.push({ rank: p?.state === "todo" ? 0 : 1, html: ndRow({ c: e.c, p, label: "やること", cls: "is-task", st: stageOf(e.c, e), title: e.title, button: memoCheck(e.c, e) }) });
    }
    // 選考中で自分の番なのに、これからの締切・日程も、やることもないルート
    for (const { c, p } of routes.filter(({ c, p }) => !isWaiting(c, p) && !nextEvent(c, p.id) && !hasTask(c, p))) {
      items.push({ rank: 0, html: ndRow({ c, p, label: "未登録", st: stepStage(c, p), title: "次の締切・日程が未登録",
        button: `<button class="ag-act" data-modal="ev:${esc(c.slug)}:new~${esc(p.id)}~${Math.max(flowIndex(p), 0)}">日付を入れる</button>` }) });
    }
  }
  if (f !== "mine") {
    // 結果待ちで、連絡の予定日を入れていないルート
    for (const { c, p } of routes.filter(({ c, p }) => isWaiting(c, p) && !(pendingResult(c, p) || resultEvent(c, p.id)))) {
      items.push({ rank: 0, html: ndRow({ c, p, label: "結果待ち", cls: "is-result", st: stepStage(c, p), title: `${p.step || "選考"}の結果の連絡日が未登録`,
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
      items.push({ rank: 2, html: ndRow({ c, label: "募集", title: `次の募集・早期選考が出ていないか確かめる（${n == null ? "まだ確認していない" : n === 0 ? "今日確認した" : `${n}日前に確認`}）`,
        button: `<button class="ag-act" data-checked="${esc(c.slug)}">確認した</button>` }) });
    }
  }
  return items.sort((a, b) => a.rank - b.rank).map((x) => x.html);
}

export function viewHome(query = new URLSearchParams()) {
  const t = today();
  const f = FILTERS[query.get("f")] ? query.get("f") : "";
  const d = query.get("d") || "";
  // 様子見・志望度が未設定の企業と、終了した企業（見送り・辞退・不合格）の予定は出さない
  const live = liveEvents().filter((e) => e.date);
  const ahead = live.filter((e) => daysUntil(e.date) >= 0).sort(byWhen);
  const mineAhead = ahead.filter((e) => !isResult(e));
  const waitAhead = ahead.filter(isResult);
  // 過ぎた予定（自分の番）と、予定日を過ぎた結果の連絡（メールを確かめる）
  const overdue = live.filter((e) => daysUntil(e.date) < 0 && daysUntil(e.date) >= -PAST_DAYS).sort(byWhen);
  const noDate = noDateItems(f);
  const nMine = mineAhead.length + noDateItems("mine").length;
  const nWait = waitAhead.length + noDateItems("wait").length;
  const shown = f === "mine" ? mineAhead : f === "wait" ? waitAhead : ahead;
  const chip = (k, n) => `<a class="chip" href="${homeHref({ f: k, d })}"${k === f ? ' aria-current="true"' : ""}>${FILTERS[k]}${n != null ? `<span>${n}</span>` : ""}</a>`;

  let html = `
    <header class="page-head home-head">
      <h1 class="page-title">${t.getMonth() + 1}月${t.getDate()}日<span class="wd">${WD[t.getDay()]}曜日</span></h1>
    </header>
    <nav class="chips home-filter" aria-label="絞り込み">${chip("", null)}${chip("mine", nMine)}${chip("wait", nWait)}</nav>
    <div class="dash"><div class="dash-main">`;

  // 期限が過ぎた予定は1行に畳む。開くと一覧と「すべて済みにする」
  if (overdue.length && f !== "wait") {
    html += `<details class="overdue" id="overdue"><summary>期限が過ぎて済みになっていない予定が<b>${overdue.length}</b>件あります</summary>
      <div class="overdue-body"><p class="hint">終わったものは「状況」から済みにします。応募しないなら、そのルートを「見送り」にします。</p>
      <ul class="ag-list">${overdue.map((e) => agendaRow(e, { date: true })).join("")}</ul>
      <button class="btn wide" data-done-all="${esc(overdue.map((e) => `${e.c.slug}:${e.i}`).join(","))}">${overdue.length}件をすべて済みにする</button></div></details>`;
  }

  if (noDate.length) {
    const [head, rest] = [noDate.slice(0, SHOW), noDate.slice(SHOW)];
    html += `<section class="home-sec nodate-sec"><h2 class="sec">日付が決まっていないこと<span class="count">${noDate.length}</span></h2>
      <ul class="ag-list">${head.join("")}</ul>
      ${rest.length ? `<details class="nd-more"${ui.moreOpen ? " open" : ""}><summary>ほか${rest.length}件</summary><ul class="ag-list">${rest.join("")}</ul></details>` : ""}</section>`;
  }

  // 予定の一覧: 今日から先を、日ごとに全部
  html += `<section class="home-sec agenda-sec"><h2 class="sec">${f === "wait" ? "結果の連絡" : "これからの予定"}<span class="count">${shown.length}</span></h2>`;
  if (shown.length) {
    let month = t.getMonth();
    const days = new Map();
    for (const e of shown) days.set(e.date, [...(days.get(e.date) || []), e]);
    for (const [iso, evs] of days) {
      const m = Number(iso.slice(5, 7)) - 1;
      if (m !== month) {
        month = m;
        html += `<p class="ag-month">${m + 1}月</p>`;
      }
      const n = daysUntil(iso);
      html += `<h3 class="ag-day${urgency(n) ? ` is-${urgency(n)}` : ""}"><span>${esc(dayLabel(iso))}</span><small>${n > 1 ? esc(remainText(n)) : ""}</small></h3>
        <ul class="ag-list">${evs.map((e) => agendaRow(e)).join("")}</ul>`;
    }
  } else {
    html += `<p class="empty-panel">${f === "wait" ? "連絡を待っている結果はありません。" : "これからの予定はありません。"}<br><a href="#/companies" data-goto-tab="plan">応募前の企業を見る</a></p>`;
  }
  html += `</section></div>`;

  // 月のカレンダー。広い画面ではいつも開き、狭い画面では畳んで上に置く
  const wide = matchMedia("(min-width: 1024px)").matches;
  html += `<aside class="dash-side"><details class="cal-card" id="cal-card"${wide || ui.calOpen || d ? " open" : ""}><summary>${ICONS.cal}カレンダー</summary>${monthCard(d, f)}</details></aside></div>`;
  return html + `<div class="fab-space"></div><a class="fab" href="#/add${d ? `/${esc(d)}` : ""}" aria-label="予定を追加">${ICONS.plus}</a>`;
}
