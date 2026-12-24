// 画面: 企業ページ
// 上から、企業の名前とログイン・リンク → 選考ルート（進み具合の線と、いまの段階でやること）→ 予定と記録。広い画面では右にメモ。
// 同じことは1か所にだけ書く。ルートの状況・段階・結果待ちはそのルートの中身に、
// 予定と記録（済んだ予定を含む）は「予定と記録」の1か所にまとめる

import { KIND_SHORT, PRIORITY_LABEL, STATES } from "../config.js";
import { hasNote } from "../data.js";
import { daysUntil, evRemain, evWhen, fmtDate, remainText } from "../dates.js";
import { esc, renderMarkdown } from "../md.js";
import { bySlug, byWhen, defaultProgram, flowIndex, hasLogin, isUndated, isWaiting, programOf, resultEvent, routeOfEvent, stageKey, stageOf, stepEvents, stepOf } from "../model.js";
import { ICONS, kindName, sortPrograms, track, waitTag } from "../parts.js";
import { state } from "../store.js";
import { actButton, stageTag, taskItem, taskList } from "./agenda.js";

// 箇所ごとの編集（鉛筆）と追加（＋）のボタン。押すとその箇所だけのモーダルが開く
const editBtn = (spec, label) => `<button class="ic-edit" data-modal="${spec}" title="${label}" aria-label="${label}">${ICONS.edit}</button>`;
const addBtn = (spec, label) => `<button class="act" data-modal="${spec}">${ICONS.plus}${label}</button>`;

// 予定にルートの種類を添える（ルートが複数あるときだけ）
const routeTag = (c, e) => {
  const p = c.programs.length > 1 && programOf(c, e.program);
  return p ? `<span class="ag-route">${esc(KIND_SHORT[p.kind] || p.kind)}</span>` : "";
};

// これからの予定の1行: 日付（締切・期間・結果の言い方で）｜段階の札と内容｜残り日数｜状況のボタン（済み・編集はその中）
function evItem(c, e, tag = true) {
  const w = evWhen(e);
  const r = evRemain(e);
  return `
    <li class="tl-row">
      <span class="tl-when">${esc(w.main)}${w.sub ? `<small>${esc(w.sub)}</small>` : ""}</span>
      <span class="tl-body">${tag ? routeTag(c, e) + stageTag(stageOf(c, e)) : ""}${esc(e.title)}</span>
      <em class="${r.cls}">${esc(r.text)}</em>
      ${actButton(c, e)}
    </li>`;
}

// 結果待ちのとき: いつ頃結果が出るか。受けた日から連絡の予定日までを帯で見せる
function resultBox(c, p) {
  const r = resultEvent(c, p.id);
  const key = `${esc(c.slug)}:${esc(p.id)}`;
  const since = p.waitingSince ? `${fmtDate(p.waitingSince)}に受けた` : "";
  if (!r) {
    return `<div class="result-box is-empty"><p>${esc([since, "結果の連絡日は未登録"].filter(Boolean).join("。"))}</p>
      <button class="btn small" data-modal="result:${key}">${ICONS.cal}連絡日を入れる</button></div>`;
  }
  const n = daysUntil(r.date);
  // 受けた日（なければ今日）から予定日までの、いまの位置
  const from = p.waitingSince && p.waitingSince < r.date ? p.waitingSince : null;
  const pct = from ? Math.max(0, Math.min(100, Math.round((-daysUntil(from) / (daysUntil(r.date) - daysUntil(from))) * 100))) : null;
  return `<div class="result-box">
    <p class="rb-when"><b class="rb-date">${esc(fmtDate(r.date))}</b><span>までに連絡</span><em>${esc(n < 0 ? "予定日を過ぎた" : remainText(n))}</em>${editBtn(`result:${key}`, "連絡日を変える")}</p>
    ${pct != null ? `<div class="rb-bar" role="img" aria-label="予定日まで${pct}%"><i data-css="width:${pct}%"></i></div>` : ""}
    ${since ? `<p class="hint">${esc(since)}</p>` : ""}
    ${n < 0 ? '<p class="hint">予定日を過ぎました。連絡を確認して、「状況を変える」から「通過」か「不合格」を選んでください。</p>' : ""}
  </div>`;
}

// いまの段階の締切（日程）と、日付のないやること。段階を進める操作は「状況を変える」に任せ、ここには日付の編集だけを置く。
// 同じ段階に予定がいくつもあるときは下に並べ、それぞれに状況のボタンを1つ
function stepBox(c, p, i) {
  const step = p.flow[i];
  const key = `${esc(c.slug)}:${esc(p.id)}`;
  const evs = stepEvents(c, p, i);
  const [e, ...more] = evs.filter((x) => !isUndated(x));
  const tasks = taskList(c, evs.filter(isUndated));
  if (!e) {
    return `<div class="step-box is-empty"><p>${esc(step)}の締切・日程は未登録</p>
      <button class="btn small" data-modal="ev:${key.replace(":", ":new~")}~${i}">${ICONS.cal}締切を入れる</button>${tasks}</div>`;
  }
  const rm = evRemain(e);
  const w = evWhen(e);
  return `<div class="step-box ${rm.cls}">
    <p class="rb-when"><b class="rb-date">${esc(fmtDate(e.date))}</b><span>${esc(w.main.replace(fmtDate(e.date), "").trim())}</span><em>${esc(rm.text)}</em>${editBtn(`ev:${esc(c.slug)}:${e.i}`, "この予定を編集")}</p>
    <p class="box-title">${esc(e.title)}</p>
    ${w.sub ? `<p class="hint">${esc(w.sub)}</p>` : ""}
    ${tasks}
    ${more.length ? `<ul class="tl-list">${more.map((x) => evItem(c, x, false)).join("")}</ul>` : ""}
  </div>`;
}

function programPanel(c, p) {
  const s = p.state;
  const idx = flowIndex(p);
  const key = `${esc(c.slug)}:${esc(p.id)}`;
  const waiting = isWaiting(c, p);
  // 募集の受付状況は、応募する前にだけ大事。応募したあとは「募集の情報」に畳む
  const recruit = [p.status && p.status !== "不明" ? p.status : "", p.period || ""].filter(Boolean).map(esc).join("　");
  // 応募前は、締切が入っている最初の段階。どこにもなければ最初の段階
  const first = p.flow.findIndex((_, i) => stepEvents(c, p, i).length);
  const at = s === "plan" || idx < 0 ? Math.max(first, 0) : idx;

  // いまどこか（状況と段階）と、それを変えるボタン1つ
  const now = s === "todo" && p.step ? `<b class="now-step stg-${stageKey(p.step)}">${esc(p.step)}</b>${waiting ? waitTag : ""}` : `<b class="now-step">${esc(STATES[s].label)}</b>`;
  let html = `<section class="prog-panel">
    <header class="prog-head"><h3 class="prog-title">${esc(p.title || p.kind)}</h3>${editBtn(`prog:${key}`, "この選考ルートを編集")}</header>
    ${track(c, p)}
    <div class="prog-now${s === "todo" && p.step ? ` stg-${stageKey(p.step)}` : ""}">
      <div class="prog-state">${now}${s === "plan" && recruit ? `<span class="prog-recruit">${recruit}</span>` : ""}
        <button class="btn primary state-btn ${s}" data-sheet="p:${key}" aria-haspopup="dialog" aria-label="状況を変える（いまは${esc(STATES[s].label)}${waiting ? "・結果待ち" : ""}）">状況を変える</button></div>`;
  if (waiting) {
    // 結果待ちの間も、この段階に残っているやること（案内が来たら… など）は見せる
    const rest = stepEvents(c, p, idx);
    html += resultBox(c, p) + (rest.some((e) => !isUndated(e)) ? `<ul class="tl-list">${rest.filter((e) => !isUndated(e)).map((e) => evItem(c, e, false)).join("")}</ul>` : "") + taskList(c, rest.filter(isUndated));
  } else if (p.flow.length && (s === "plan" || s === "todo")) html += stepBox(c, p, at);
  html += `</div>`;

  // 先の段階に付いた予定とやること（段階の順に）
  if (s === "plan" || s === "todo") {
    const later = p.flow.map((name, i) => [name, i > at ? stepEvents(c, p, i) : []]).filter(([, es]) => es.length);
    if (later.length) {
      html += `<div class="prog-later"><h4>このあとの段階</h4>${later.map(([name, es]) => {
        const dated = es.filter((e) => !isUndated(e));
        return `<div>${stageTag({ name, k: stageKey(name) })}${dated.length ? `<ul class="tl-list">${dated.map((e) => evItem(c, e, false)).join("")}</ul>` : ""}${taskList(c, es.filter(isUndated))}</div>`;
      }).join("")}</div>`;
    }
  }

  // 調べた募集の情報は畳んでおく（募集ページ・エントリーのリンクは上のリンクの列に）
  const showRecruit = s !== "plan" && recruit;
  const src = p.source && p.source !== p.url ? `<p><a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">出典</a></p>` : "";
  if (p.process || showRecruit || src) {
    html += `<details class="prog-info"><summary>募集の情報</summary><div class="md">
      ${showRecruit ? `<p class="prog-recruit">${recruit}</p>` : ""}
      ${p.process ? `<div class="prog-process">${renderMarkdown(p.process)}</div>` : ""}
      ${src}</div></details>`;
  }
  return html + `</section>`;
}

// 上のまとまり: ログイン（マイページ・ID・PW と、その編集）・ESのノート・調べたリンク。
// ID は見せたまま、パスワードは伏せたまま、押すとコピー
function linkBar(c, p) {
  const m = c.mypage;
  const slugE = esc(c.slug);
  const link = (url, label) => `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}${ICONS.out}</a>`;
  const seen = new Set();
  const links = [[c.recruitUrl, "採用ページ"], [p?.url, "募集ページ"], [p?.entryUrl, "エントリー"]]
    .filter(([u]) => u && !seen.has(u) && seen.add(u))
    .map(([u, l]) => link(u, l)).join("");
  const cred = (v, label, shown) => (v ? `<button class="cred-chip" data-copy="${esc(v)}" data-copy-label="${label}" title="${label}をコピー" aria-label="${label}をコピー"><small>${label === "ID" ? "ID" : "PW"}</small><code>${esc(shown)}</code>${ICONS.copy}</button>` : "");
  const login = hasLogin(c)
    ? `${m.url ? `<a class="btn primary" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${ICONS.door}マイページ</a>` : ""}${cred(m.id, "ID", m.id)}${cred(m.password, "パスワード", "••••••")}${editBtn(`login:${slugE}`, "ログイン情報を編集")}`
    : addBtn(`login:${slugE}`, "マイページのログインを登録");
  const note = hasNote(c.slug) ? `<a class="btn" href="#/doc/${encodeURIComponent(`notes/${c.slug}.md`)}">${ICONS.doc}ES・企業研究</a>` : "";
  return `<section class="login-card"><div class="login-box">${login}</div>${note || links ? `<div class="quick">${note}${links}</div>` : ""}</section>`;
}

// これからの予定は近いものだけ見せ、残りは畳む
const SOON = 5;
const PAST = 8;

// 予定と記録: これからの予定（チェックで済み）→ 記録を書く欄 → 済んだ予定と記録を新しい順に
function timeline(c, p) {
  const slugE = esc(c.slug);
  const all = c.events.map((e, i) => ({ ...e, i }));
  // 結果待ちの欄に出した連絡予定は重ねない
  const shown = c.programs.filter((q) => isWaiting(c, q)).map((q) => resultEvent(c, q.id)).filter(Boolean);
  const isShown = (e) => shown.some((r) => r.program === e.program && r.date === e.date && r.title === e.title);
  // 段階に付いた締切・日程とやることは、進んでいるルートの中（いまの段階から先）に出す。
  // 終わったルートの段階のものは出さない。残り（段階のないもの・通り過ぎた段階に残ったもの）をここに
  const elsewhere = (e) => {
    const q = routeOfEvent(c, e);
    return !!q && stepOf(c, e) >= (q.state === "plan" || q.state === "todo" ? Math.max(flowIndex(q), 0) : 0);
  };
  const open = all.filter((e) => !e.done && !isShown(e) && !elsewhere(e)).sort(byWhen);
  const dated = open.filter((e) => !isUndated(e));
  const tasks = open.filter(isUndated);
  const past = [
    ...all.filter((e) => e.done && e.date).map((e) => ({ date: e.date, ev: e })),
    ...c.history.map((h) => ({ date: h.date, text: h.text })),
  ].sort((a, b) => b.date.localeCompare(a.date) || (a.ev ? 1 : 0) - (b.ev ? 1 : 0));
  const pastItem = (x) => x.ev
    ? `<li class="tl-row tl-ev"><span class="tl-when">${esc(fmtDate(x.date))}</span><span class="tl-body"><span class="tl-done">済み</span>${routeTag(c, x.ev)}${esc(x.ev.title)}</span>${actButton(c, x.ev)}</li>`
    : `<li class="tl-row"><span class="tl-when">${esc(fmtDate(x.date))}</span><span class="tl-body">${esc(x.text)}</span></li>`;
  const head = past.slice(0, PAST);
  const rest = past.slice(PAST);
  return `<section class="timeline"><h2 class="sec">予定と記録<span class="sec-acts">${addBtn(`ev:${slugE}:new~${p ? esc(p.id) : ""}`, "予定")}${addBtn(`record:${slugE}`, "記録")}</span></h2>
    ${dated.length ? `<ul class="tl-list ev-list">${dated.slice(0, SOON).map((e) => evItem(c, e)).join("")}</ul>` : ""}
    ${dated.length > SOON ? `<details class="tl-more"><summary>その先の予定 ${dated.length - SOON}件</summary><ul class="tl-list ev-list">${dated.slice(SOON).map((e) => evItem(c, e)).join("")}</ul></details>` : ""}
    ${tasks.length ? `<ul class="tasks ev-list">${tasks.map((e) => taskItem(c, e)).join("")}</ul>` : ""}
    ${head.length ? `<h3 class="tl-head">これまで</h3><ol class="tl-list history">${head.map(pastItem).join("")}</ol>` : ""}
    ${rest.length ? `<details class="tl-more"><summary>それより前 ${rest.length}件</summary><ol class="tl-list history">${rest.map(pastItem).join("")}</ol></details>` : ""}
  </section>`;
}

export function viewCompany(slug, pid) {
  const c = bySlug(slug);
  if (!c) return `<p class="empty">この企業は見つかりません。<a class="btn small" href="#/companies">企業一覧に戻る</a></p>`;
  const p = programOf(c, pid) || defaultProgram(c);
  const slugE = esc(c.slug);
  const meta = [c.industry, c.salary ? `初任給 ¥${Number(c.salary).toLocaleString()}` : "", c.avgSalary].filter(Boolean);

  // 選考ルートが複数あればタブで切り替える。選考中・内定 → 応募前 → 終了の順
  const tabs = c.programs.length > 1
    ? `<nav class="prog-list" aria-label="選考ルート">${sortPrograms(c).map((q) => `<a class="prog-tab st-${q.state}" href="#/c/${slugE}/${esc(q.id)}"${q.id === p.id ? ' aria-current="true"' : ""}><b>${esc(kindName(q))}</b><span>${esc(q.title || q.kind)}</span><small>${q.state === "todo" ? esc(q.step || STATES.todo.label) : STATES[q.state].label}</small></a>`).join("")}</nav>`
    : "";

  return `
    <a class="back" href="#/companies">企業</a>
    <header class="co-hero">
      <h1 class="page-title">${esc(c.name)}</h1>
      <div class="stars" role="group" aria-label="志望度">
        ${[1, 2, 3].map((n) => `<button data-prio="${slugE}:${n}" aria-pressed="${n <= (c.priority || 0)}" aria-label="志望度 ${n}">★</button>`).join("")}
        <span class="stars-label">${esc(PRIORITY_LABEL[c.priority] || "志望度は未設定")}</span>
      </div>
      ${editBtn(`basic:${slugE}`, "基本情報を編集")}
      <p class="co-facts">${meta.map((x) => `<span>${esc(x)}</span>`).join("")}</p>
    </header>
    ${c.dropped ? `<section class="dropped-banner"><p><b>見送りにした企業</b><span>${esc(fmtDate(c.dropped))}に見送りにしました。ホームと志望度のタブには出ません。</span></p><button class="btn" data-drop="${slugE}:off">見送りをやめる</button></section>` : ""}
    ${linkBar(c, p)}
    <div class="co-grid">
      <div class="co-main">
        <h2 class="sec">選考ルート${addBtn(`prog:${slugE}:`, "ルート")}</h2>
        ${tabs}
        ${p ? programPanel(c, p) : `<p class="empty-panel">選考ルート（本選考・インターンなど）が登録されていません。上の「ルート」から追加してください。</p>`}
        ${timeline(c, p)}
      </div>
      <aside class="co-side">
        <h2 class="sec">メモ${editBtn(`memo:${slugE}`, "メモを編集")}</h2>
        ${c.memo?.trim() ? `<div class="md">${renderMarkdown(c.memo)}</div>` : `<p class="hint">調べたことや出典はここに。</p>`}
        ${!hasNote(c.slug) && !state.docs ? '<p class="hint">ノートを読み込み中…</p>' : ""}
      </aside>
    </div>`;
}
