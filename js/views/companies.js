// 画面: 企業一覧

import { CHECK_DAYS, COMPANY_TABS, ENDED, INDUSTRIES, SORTS } from "../config.js";
import { daysUntil, fmtDate, remainText, urgency } from "../dates.js";
import { esc } from "../md.js";
import { byWhen, companyStatus, hasLogin, isDropped, isEnded, nextEvent, sinceChecked, stageKey } from "../model.js";
import { ICONS, liveProgram, loginButtons, progRow, sortPrograms, stars } from "../parts.js";
import { state, ui } from "../store.js";

export function currentTab() {
  if (COMPANY_TABS.some((t) => t.v === ui.ctab)) return ui.ctab;
  // いちばん志望度の高い、企業があるタブ
  return (COMPANY_TABS.find((t) => t.v !== "dropped" && state.companies.some(t.test)) || { v: "p0" }).v;
}

// 広い画面では、志望度の列を並べたボード（カードをつかんで動かせる）。狭い画面ではタブで1列ずつ
export const boardWide = matchMedia("(min-width: 1200px)");

export const searching = () => !!ui.cq.trim();

export function companyPool() {
  const q = ui.cq.trim().toLowerCase();
  return state.companies.filter(
    (c) =>
      (!ui.industry || c.industry === ui.industry) &&
      (!q || `${c.name} ${c.industry} ${c.programs.map((p) => p.title).join(" ")}`.toLowerCase().includes(q)),
  );
}

// 行の状況のラベル
export const statusTag = (c) => {
  const st = companyStatus(c);
  return `<span class="co-status st-${st.k}">${esc(st.label)}</span>`;
};

// 志望の企業で選考がないとき: いつ確かめたかと「確認した」ボタン
export function checkLine(c) {
  if (companyStatus(c).k !== "check") return "";
  const n = sinceChecked(c);
  const stale = n == null || n >= CHECK_DAYS;
  return `<p class="co-check${stale ? " stale" : ""}"><span>${n == null ? "まだ確認していない" : n === 0 ? "今日確認した" : `${n}日前に確認`}</span>
    <span class="cc-hint">次の募集・早期選考の案内がないか</span><button class="btn small" data-checked="${esc(c.slug)}">${ICONS.check}確認した</button></p>`;
}

// ボードのカード: つかむと企業ごと動く（中のリンクだけがつかまれないように止める）
const drag = (c) => ` draggable="true" data-card="${esc(c.slug)}" title="つかんで別の列へ動かすと、志望度が変わる"`;
const holdLinks = (html) => html.replace(/<a /g, '<a draggable="false" ');

// 志望度のボード。左から 第一志望群・受けたい・様子見、右端に未設定と見送り（名前だけ）
function board(items, row) {
  const lane = (v, mini = false) => {
    const t = COMPANY_TABS.find((x) => x.v === v);
    const list = items.filter(t.test);
    const cards = list.map((c) => (mini ? `<li class="co-item co-mini"${drag(c)}><a class="co-name" href="#/c/${esc(c.slug)}">${esc(c.name)}</a></li>` : row(c, true))).join("");
    return `<section class="lane" data-lane="${v}" aria-label="${t.label}">
      <h2 class="lane-head">${t.label}<span>${list.length}</span>${v === "p1" ? "<small>ホームに出ない</small>" : ""}</h2>
      ${list.length ? `<ul class="co-list${mini ? " is-mini" : ""}">${cards}</ul>` : '<p class="lane-empty">ここへ動かす</p>'}</section>`;
  };
  return holdLinks(`<div class="co-board">${lane("p3")}${lane("p2")}${lane("p1")}<div class="lane-side">${lane("p0", true)}${lane("dropped", true)}</div></div>`);
}

export function companyRows() {
  const byName = (a, b) => a.name.localeCompare(b.name, "ja");
  const byDeadline = (a, b) => {
    const na = nextEvent(a);
    const nb = nextEvent(b);
    if (na && nb) return byWhen(na, nb);
    if (na || nb) return na ? -1 : 1;
    return (b.priority || 0) - (a.priority || 0) || byName(a, b);
  };
  const order = {
    deadline: byDeadline,
    // 初任給が分からない企業は後ろに
    salary: (a, b) => (b.salary || 0) - (a.salary || 0) || byDeadline(a, b),
    priority: (a, b) => (b.priority || 0) - (a.priority || 0) || byDeadline(a, b),
  }[ui.sort] || byDeadline;
  const tab = currentTab();
  const test = COMPANY_TABS.find((t) => t.v === tab).test;
  // 名前で探しているときは、タブに関係なく全部の企業から出す（ログイン情報を引くため）
  // 締切が近い順（いつもの並び）のときは、同じタブの中を 内定・選考中 → 要確認 → 応募前 → 予定なし → 終了 の順に分ける。
  // 初任給・志望度で並べるときは、その順だけ
  const grouped = !ui.sort || ui.sort === "deadline";
  const wide = boardWide.matches;
  const items = companyPool().filter((c) => wide || searching() || test(c)).sort((a, b) => (grouped ? companyStatus(a).rank - companyStatus(b).rank : 0) || order(a, b));

  // 企業の下に、選考ルート（本選考・インターン・説明会など）を1行ずつ。
  // 進んでいる企業では、終わったルートはまとめて件数だけ出す
  const row = (c, inBoard = false) => {
    const progs = sortPrograms(c);
    const shown = isEnded(c) ? progs : progs.filter((p) => !ENDED.has(p.state));
    const hidden = progs.length - shown.length;
    // どのルートにも属さない予定
    const loose = c.events.filter((e) => !e.program || !c.programs.some((p) => p.id === e.program));
    const nx = nextEvent({ events: loose });
    // カード: 上に企業（名前・業界と初任給、右上に状況）、中に選考ルート、下にログインのボタン。
    // 志望度はタブで分かれているので、名前で探しているときだけ★を出す
    const salary = c.salary ? `初任給 ¥${Number(c.salary).toLocaleString()}` : ui.sort === "salary" ? "初任給 不明" : "";
    const live = !isDropped(c) && liveProgram(c);
    return `
      <li class="co-item co-card${live ? ` is-live stg-${stageKey(live.step)}` : ""} st-${companyStatus(c).k}${isDropped(c) ? " is-dropped" : ""}"${inBoard ? drag(c) : ""}>
        <a class="co-row" href="#/c/${esc(c.slug)}">
          ${inBoard ? '<i class="grip" aria-hidden="true"></i>' : ""}<span class="co-name">${esc(c.name)}</span>${searching() && !inBoard ? stars(c) : ""}${statusTag(c)}
          <span class="co-meta">${c.industry ? `<span class="co-ind">${esc(c.industry)}</span>` : ""}${salary ? `<span class="co-salary">${esc(salary)}</span>` : ""}</span>
        </a>
        ${shown.length ? `<ul class="cp-list">${shown.map((p) => `<li>${progRow(c, p)}</li>`).join("")}</ul>` : ""}
        ${nx ? `<p class="co-next ${urgency(daysUntil(nx.date))}"><b>${esc(fmtDate(nx.date))}</b><span>${esc(nx.title)}</span><em>${esc(remainText(daysUntil(nx.date)))}</em></p>` : ""}
        ${checkLine(c)}
        ${hasLogin(c) || hidden ? `<div class="co-foot">${hasLogin(c) ? `<div class="co-login">${loginButtons(c)}</div>` : ""}${hidden ? `<span class="cp-more">終了したルート ${hidden}</span>` : ""}</div>` : ""}
      </li>`;
  };
  if (wide) return items.length ? board(items, row) : `<p class="empty">当てはまる企業はありません。</p>`;

  // ホームに出ないタブだけ、その旨を添える
  const hints = {
    p1: "ここの企業の予定は、ホームには出ません。",
    p0: "ここの企業の予定は、ホームには出ません。企業ページの★で志望度を付けると、上のタブに移ります。",
    dropped: "ホームには出ません。企業ページの「見送りをやめる」で元のタブに戻ります。",
  };
  const empty = {
    p3: "第一志望群の企業はまだありません。企業ページの★を3つにすると、ここに出ます。",
    p2: "受けたい企業はまだありません。企業ページの★を2つにすると、ここに出ます。",
    p1: "様子見の企業はまだありません。企業ページの★を1つにすると、ここに出ます。",
    p0: "志望度を決めていない企業はありません。",
    dropped: "見送りにした企業はありません。見送る企業は、企業ページの基本情報（鉛筆）で「この企業は見送る」に印を付けると、ここに移ります。",
  };
  if (searching()) return items.length ? `<ul class="co-list">${items.map((c) => row(c)).join("")}</ul>` : `<p class="empty">「${esc(ui.cq)}」に当てはまる企業はありません。</p>`;
  return (hints[tab] && items.length ? `<p class="hint tab-hint">${hints[tab]}</p>` : "") + (items.length ? `<ul class="co-list">${items.map((c) => row(c)).join("")}</ul>` : `<p class="empty">${empty[tab]}</p>`);
}

export function viewCompanies() {
  const counts = {};
  for (const c of state.companies) if (c.industry) counts[c.industry] = (counts[c.industry] || 0) + 1;
  const industries = [...INDUSTRIES.filter((i) => counts[i]), ...Object.keys(counts).filter((i) => !INDUSTRIES.includes(i))];
  const tab = currentTab();
  const pool = companyPool();
  return `
    <header class="page-head home-head">
      <h1 class="page-title">企業</h1>
      <a class="btn primary" href="#/new">${ICONS.plus}企業を追加</a>
    </header>
    ${boardWide.matches ? "" : `<div class="ctabs" role="tablist" aria-label="志望度">
      ${COMPANY_TABS.map((t) => `<button role="tab" data-ctab="${t.v}" aria-selected="${!searching() && t.v === tab}">${t.label}<span>${pool.filter(t.test).length}</span></button>`).join("")}
    </div>`}
    <div class="filter-bar">
      <input id="cq" class="search-box" type="search" placeholder="${boardWide.matches ? "企業名で絞り込む" : "企業名で探す（全部のタブから）"}" value="${esc(ui.cq)}" enterkeyhint="search" aria-label="企業名で探す">
      <select id="co-ind" aria-label="業界"><option value="">すべての業界</option>${industries.map((i) => `<option value="${esc(i)}"${ui.industry === i ? " selected" : ""}>${esc(i)}（${counts[i]}）</option>`).join("")}</select>
      <select id="co-sort" aria-label="並び順">${SORTS.map((o) => `<option value="${o.v}"${o.v === ui.sort ? " selected" : ""}>${o.label}</option>`).join("")}</select>
    </div>
    <div id="co-results">${companyRows()}</div>`;
}
