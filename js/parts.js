// 画面の部品

import { ENDED, KIND_SHORT, PRIORITY_LABEL, STATE_RANK, STATES } from "./config.js";
import { daysUntil, fmtDate, remainText, urgency } from "./dates.js";
import { esc } from "./md.js";
import { flowIndex, isDropped, isUndated, isWaiting, nextEvent, pendingResult, resultEvent, stageKey, stepEvents } from "./model.js";
import { state } from "./store.js";

export const ICONS = {
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>',
  door: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l4 4-4 4M14 12H4"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg>',
  filter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
};

// 狭い所（カレンダーのマス）に入れる短い企業名: 「株式会社」とかっこの中を省く
export const shortName = (c) => c.name.replace(/株式会社|（.*?）|\(.*?\)/g, "").trim() || c.name;

// 選考の種類。色は付けない（色は選考の段階だけに使う）
export const kindName = (p) => KIND_SHORT[p.kind] || p.kind;

export const statePill = (s) => `<span class="pill ${s}">${STATES[s].label}</span>`;

// 結果待ちの印。相手の番なので、カレンダーと同じ斜線で
export const waitTag = '<span class="tag-wait">結果待ち</span>';

export const stars = (c) => (c.priority ? `<span class="stars-mini" title="志望度: ${PRIORITY_LABEL[c.priority]}">${"★".repeat(c.priority)}</span>` : "");

// いま進んでいる（選考中・内定の）ルートのうち、先頭のもの
export const liveProgram = (c) => sortPrograms(c).find((p) => p.state === "todo" || p.state === "offer");

// 選考ルートを、選考中・内定 → 応募前 → 終了の順に。同じなら次の予定が近い順
export function sortPrograms(c) {
  const when = (p) => (nextEvent(c, p.id) || resultEvent(c, p.id))?.date || "9999";
  return [...c.programs].sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || when(a).localeCompare(when(b)));
}

// ---------- 進み具合の線 ----------
// 段階を左から（狭い画面の企業ページでは上から）つなぐ。通った段階は塗り、いまの段階は大きく、先の段階は輪郭だけ。
// 色は段階の種類（config.js の STAGES）。結果待ちのいまの段階は斜線
const stationClass = (c, p, i) => {
  const idx = flowIndex(p);
  const past = p.state === "offer" || i < idx;
  return `${past ? "past" : i === idx ? `now${isWaiting(c, p) ? " wait" : ""}` : "next"} stg-${stageKey(p.flow[i])}`;
};

// 企業一覧の小さい線。いまの段階の名前は隣に書くので、ここは形だけ
export const trackMini = (c, p) =>
  p.flow.length ? `<span class="track-mini" aria-hidden="true">${p.flow.map((_, i) => `<i class="${stationClass(c, p, i)}"></i>`).join("")}</span>` : "";

// 企業ページの線。段階を押すと、いまの段階をそこにする
export function track(c, p) {
  if (!p.flow.length) return "";
  const key = `${esc(c.slug)}:${esc(p.id)}`;
  const idx = flowIndex(p);
  const ended = ENDED.has(p.state);
  return `<ol class="route${ended ? " dim" : ""}" aria-label="選考の段階">${p.flow.map((name, i) => {
    // これからの段階には、その段階の締切・日程の日付を添える
    const dl = p.state !== "offer" && !ended && i >= Math.max(idx, 0) ? stepEvents(c, p, i).find((e) => !isUndated(e)) : null;
    const tag = dl ? `<span class="st-dl">${esc(fmtDate(dl.date))}${dl.kind === "event" ? "" : " 締切"}</span>` : "";
    return `<li class="${stationClass(c, p, i)}"${i === idx ? ' aria-current="step"' : ""}><button class="station" data-step="${key}:${i}" title="押すと、いまの段階を「${esc(name)}」にする"><span class="st"></span><span class="route-name">${esc(name)}</span>${tag}</button></li>`;
  }).join("")}</ol>`;
}

// 選考ルート1つの行（企業一覧）。選考中なら進み具合の線・いまの段階・次の日付、応募前なら名前と受付状況・次の日付
export function progRow(c, p) {
  const s = p.state;
  const nx = nextEvent(c, p.id);
  const r = pendingResult(c, p);
  const active = s === "todo" || s === "offer";
  let state = "";
  if (s === "todo") state = `<b class="cp-step stg-${stageKey(p.step)}">${esc(p.step || "選考中")}</b>`;
  else if (s === "plan") state = p.status === "受付中" ? '<span class="cp-open">受付中</span>' : p.status === "終了" ? '<span class="cp-quiet">受付終了</span>' : "";
  else state = `<span class="cp-quiet">${STATES[s].label}</span>`;
  let when = "";
  if (isWaiting(c, p)) {
    const n = r && daysUntil(r.date);
    when = `<span class="cp-when is-wait">${waitTag}${r ? `<b>${esc(fmtDate(r.date))}まで</b><em>${esc(n < 0 ? "予定日を過ぎた" : remainText(n))}</em>` : '<span class="cp-quiet">連絡日は未登録</span>'}</span>`;
  } else if (nx && !ENDED.has(s)) {
    const n = daysUntil(nx.date);
    when = `<span class="cp-when ${urgency(n)}"><b>${esc(fmtDate(nx.date))}</b><span class="cp-ev">${esc(nx.title)}</span><em>${esc(remainText(n))}</em></span>`;
  } else if (s === "todo") when = '<span class="cp-when"><span class="cp-quiet">次の締切・日程は未登録</span></span>';
  return `<a class="cp-row st-${s}" href="#/c/${esc(c.slug)}/${esc(p.id)}">
    <span class="cp-top"><span class="cp-kind">${esc(kindName(p))}</span><span class="cp-title">${esc(p.title || p.kind)}</span>${active ? "" : state}</span>
    ${active ? `<span class="cp-track">${trackMini(c, p)}${state}</span>` : ""}${when}</a>`;
}

// マイページを開く・ID と PW をコピーするボタン（企業一覧のカード・状況のシート）
export function loginButtons(c) {
  const m = c.mypage;
  return [
    m.url && `<a class="lg-btn" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(c.name)} のマイページを開く">${ICONS.door}<span>マイページ</span></a>`,
    m.id && `<button type="button" class="lg-btn" data-copy="${esc(m.id)}" data-copy-label="ID" title="IDをコピー" aria-label="${esc(c.name)} のIDをコピー">${ICONS.copy}<span>ID</span></button>`,
    m.password && `<button type="button" class="lg-btn" data-copy="${esc(m.password)}" data-copy-label="パスワード" title="パスワードをコピー" aria-label="${esc(c.name)} のパスワードをコピー">${ICONS.copy}<span>PW</span></button>`,
  ].filter(Boolean).join("");
}

// 左のメニューの「選考中の企業」。点の色はいまの段階（結果待ちは斜線）、右は次の締切・日程（なければ結果の連絡）の日付。近い順
export function sideCompanies(slug) {
  const rows = state.companies
    .map((c) => ({ c, p: liveProgram(c) }))
    .filter(({ c, p }) => p && !isDropped(c))
    .map(({ c, p }) => {
      const nx = nextEvent(c, p.id);
      return { c, p, date: nx?.date || resultEvent(c, p.id)?.date || "", mine: !!nx };
    })
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || (b.c.priority || 0) - (a.c.priority || 0));
  if (!rows.length) return "";
  return `<h2>選考中の企業<span>${rows.length}</span></h2><ul>${rows.map(({ c, p, date, mine }) => `<li><a href="#/c/${esc(c.slug)}"${c.slug === slug ? ' aria-current="page"' : ""}>
    <i class="stg-${stageKey(p.step)}${isWaiting(c, p) ? " wait" : ""}"></i><b>${esc(shortName(c))}</b>${date ? `<small class="${mine ? urgency(daysUntil(date)) : ""}">${esc(fmtDate(date).replace(/\(.\)$/, ""))}</small>` : ""}</a></li>`).join("")}</ul>`;
}
