// 画面: 素材（正典と派生・企業のノート・そのほかの素材）

import { CANON_PATH, EXTRA_DOCS, STATE_RANK, TOPICS } from "../config.js";
import { canonNodes, parseFrom } from "../canon.js";
import { fmtDate, isoToday } from "../dates.js";
import { countChars, esc, inline, parseMarkdown, plain, renderMarkdown } from "../md.js";
import { bySlug, companyState, nextEvent } from "../model.js";
import { avatar, ICONS, statePill } from "../parts.js";
import { state } from "../store.js";

export function docName(path) {
  const extra = EXTRA_DOCS.find((d) => d.path === path);
  if (extra) return extra.name;
  const base = path.split("/").pop().replace(/\.md$/, "");
  const company = path.startsWith("notes/") ? bySlug(base) : null;
  if (company) return company.name;
  if (base === "README") return "使い方";
  if (path === CANON_PATH) return "正典";
  return base.replace(/^\d+_/, "").replace(/^_/, "");
}

// 段落の見出しの下に、ESにそのまま使える長さの文章があれば、文字数とコピーを出す
const MIN_CHARS = 60;

const pieceState = (s = "") => (s.startsWith("提出") ? "sent" : s.startsWith("確定") ? "final" : s.includes("以前") ? "old" : "draft");
const STATE_LABEL = { sent: "提出", final: "確定", draft: "下書き", old: "以前の版" };
// 「200字以内」「300〜400字」→ 上限の字数
const maxOf = (s = "") => Math.max(0, ...[...s.matchAll(/(\d+)\s*字/g)].map((m) => Number(m[1])));
const textOf = (blocks) => blocks.filter((b) => b.type === "p" || b.type === "code").map((b) => (b.type === "p" ? plain(b.text) : b.text)).join("\n");

// ノートを見出しごとに区切る。k は見出しの通し番号（「?sec=k」でその節だけを直す、「?at=k」でそこへ移る）
function sectionsOf(doc, dir) {
  const secs = [{ head: null, k: -1, blocks: [] }];
  let k = -1;
  for (const b of parseMarkdown(doc.text, { dir })) {
    if (b.type === "h" && b.level >= 2) secs.push({ head: b, k: ++k, blocks: [] });
    else secs[secs.length - 1].blocks.push(b);
  }
  return secs;
}

// 1つの設問に欄がいくつもあるES（「**研究室名（50文字以下）**」の太字の行が欄の名前）を欄ごとに分ける。
// 欄の名前は字数に数えない。欄の名前に「100文字以下」とあれば、その欄の上限にする
const LABEL = /^\*\*(.+)\*\*$/;
function fieldsOf(body) {
  const lines = body.filter((b) => b.type === "p" || b.type === "code").flatMap((b) => b.text.split("\n"));
  if (!lines.some((l) => LABEL.test(l.trim()))) return [];
  const fields = [];
  for (const l of lines) {
    const m = l.trim().match(LABEL);
    if (m) fields.push({ label: m[1], lines: [] });
    else if (fields.length) fields[fields.length - 1].lines.push(l);
    else fields.push({ label: "", lines: [l] });
  }
  return fields
    .map((f) => {
      const text = plain(f.lines.join("\n")).trim();
      return { label: f.label, text, chars: countChars(text), max: Math.max(0, ...[...f.label.matchAll(/(\d+)\s*文?字/g)].map((x) => Number(x[1]))) };
    })
    .filter((f) => f.label || f.text);
}

// ESの設問: 「## ES」の下の「### 設問」で、すぐ下に情報の行があるもの。
// 本文と補足のメモ（「> 」の行）を分ける
function questionOf(path, s) {
  const [first, ...rest] = s.blocks;
  if (first?.type !== "meta") return null;
  const meta = first.meta;
  const body = rest.filter((b) => b.type !== "quote" && b.type !== "meta");
  const memo = rest.filter((b) => b.type === "quote");
  const fields = fieldsOf(body);
  // 欄があれば、コピーと字数は答えの部分だけ（欄の名前を除く）
  const text = fields.length ? fields.map((f) => f.text).filter(Boolean).join("\n") : textOf(body);
  const st = pieceState(meta.状態);
  return {
    path,
    k: s.k,
    title: s.head.text,
    topic: (TOPICS.find((t) => t.name === meta.種類) || TOPICS.find((t) => t.key === "other")).key,
    kind: meta.種類 || "",
    text,
    chars: countChars(text),
    limit: meta.字数 || "",
    // 欄が2つ以上あるときの「字数」は欄ごとの上限なので、合計とは比べない
    max: fields.length >= 2 ? 0 : maxOf(meta.字数),
    route: meta.ルート || "",
    date: (meta.状態 || "").match(/\d{4}-\d{2}-\d{2}/)?.[0] || "",
    state: st,
    from: parseFrom(meta.元),
    // 本人が書いた文章（2026/11/12 から）
    mine: meta.書いた人 === "本人",
    html: body.map((b) => b.html).join(""),
    memo: memo.map((b) => b.html).join(""),
    fields,
  };
}

const parsed = new WeakMap();
// ノートのESの設問の一覧
function pieces(path, doc) {
  if (parsed.has(doc)) return parsed.get(doc);
  const list = [];
  let h2 = null;
  for (const s of sectionsOf(doc, "notes")) {
    if (!s.head) continue;
    if (s.head.level === 2) h2 = s.head.text;
    else if (s.head.level === 3 && h2 === "ES") {
      const q = questionOf(path, s);
      if (q && q.chars > 0) list.push(q);
    }
  }
  parsed.set(doc, list);
  return list;
}

const noteCompany = (path) => (path.startsWith("notes/") ? bySlug(path.split("/").pop().replace(/\.md$/, "")) : null);
const notePaths = () => state.docs?.find((g) => g.dir === "notes")?.paths || [];
const docLink = (path) => `#/doc/${encodeURIComponent(path)}`;
const qLink = (x) => `${docLink(x.path)}?at=${x.k}`;
const canonLink = (id = "", q = "") => `#/docs/canon${id ? `/${encodeURIComponent(id)}` : ""}${q ? `?${q}` : ""}`;
const coRank = (path) => {
  const c = noteCompany(path);
  return c ? STATE_RANK[companyState(c)] : 99;
};
const loaded = (p) => (state.docCache.has(p) ? pieces(p, state.docCache.get(p)) : []);
const notePieces = () => notePaths().flatMap(loaded);
const loadingNote = () => (state.docsLoading ? "読み込み中…" : "");

// ---------- 字数の目盛り ----------
// 原稿用紙のマス20個。1マスは上限の 1/20。本人が出すESはふだん上限の7〜9割なので、その範囲のマスに印を付ける
const CELLS = 20;
export function gauge(n, max, { small = false } = {}) {
  if (!max) return `<span class="chars">${n}字</span>`;
  const on = Math.min(CELLS, Math.round((n / max) * CELLS));
  const over = n > max;
  const cells = Array.from({ length: CELLS }, (_, i) => `<i class="${i < on ? "on" : ""}${i >= 14 && i < 18 ? " aim" : ""}"></i>`).join("");
  return `<span class="gauge${over ? " is-over" : ""}${small ? " is-small" : ""}" role="img" aria-label="${n}字（上限${max}字）">
    <span class="gauge-cells" aria-hidden="true">${cells}</span>
    <span class="gauge-n"><b>${n}</b><small>／${max}字</small>${small ? "" : over ? `<em>${n - max}字オーバー</em>` : `<span>あと${max - n}</span>`}</span></span>`;
}

// 正典のノードの版の長さを、0〜600字の物差しに目盛りで打つ
const RULER_MAX = 600;
function ruler(n) {
  const marks = n.versions.map((v) => {
    const x = Math.min(100, (v.chars / RULER_MAX) * 100);
    return `<i class="${v.mine ? "mine" : ""}" data-css="left:${x.toFixed(1)}%" title="${esc(v.head)} ${v.chars}字"></i>`;
  });
  return `<span class="ruler" aria-label="版の字数: ${esc(n.versions.map((v) => `${v.chars}字`).join("、"))}"><span class="ruler-track" aria-hidden="true">${marks.join("")}</span><span class="ruler-scale" aria-hidden="true"><span>0</span><span>200</span><span>400</span><span>600字</span></span></span>`;
}

// ---------- 素材 ----------

// 設問の種類で正典を絞り込む札
function kindChips(nodes, key, base) {
  const chip = (k, label, n) => `<a class="chip" href="${base}${k ? `?kind=${k}` : ""}"${k === key ? ' aria-current="true"' : ""}>${esc(label)}<span>${n}</span></a>`;
  return `<nav class="chips kind-chips" aria-label="設問の種類">${chip("", "すべて", nodes.length)}${TOPICS.map((t) => chip(t.key, t.name, nodes.filter((n) => n.topics.includes(t.key)).length)).join("")}</nav>`;
}

function nodeCard(n, kids) {
  const sent = kids.filter((x) => x.state === "sent").length;
  const mine = n.versions.filter((v) => v.mine).length;
  return `<li><a class="kcard${n.open ? " is-open" : ""}" href="${canonLink(n.id)}">
    <span class="kcard-top"><b class="canon-id">${esc(n.id)}</b><span class="kcard-kinds">${esc(n.kinds.join("・"))}</span></span>
    <span class="kcard-name">${esc(n.name)}</span>
    ${ruler(n)}
    <span class="kcard-foot"><span>版 <b>${n.versions.length}</b>${mine ? `<small>本人 ${mine}</small>` : ""}</span><span>派生 <b>${kids.length}</b>${sent ? `<small>提出 ${sent}</small>` : ""}</span>${n.open ? '<span class="tag draft">未完成</span>' : ""}${n.unknown ? `<span class="kcard-unknown" title="まだ分からない事実">？${n.unknown}</span>` : ""}</span>
  </a></li>`;
}

export function viewDocs(query = new URLSearchParams()) {
  let html = `<header class="page-head"><h1 class="page-title">素材</h1><p class="page-sub">ESの文章と事実は<b>正典</b>にまとめてあります。設問の種類で絞り込み、ノードから字数に合う版を選んで、各社のESに作り替えます。</p></header>`;
  if (!state.docs) return html + `<p class="hint">読み込み中…</p>`;
  const key = TOPICS.some((t) => t.key === query.get("kind")) ? query.get("kind") : "";
  const nodes = canonNodes();
  const all = notePieces();
  const shown = key ? nodes.filter((n) => n.topics.includes(key)) : nodes;
  const t = TOPICS.find((x) => x.key === key);

  html += `<h2 class="sec">正典<span class="count">${nodes.length}</span><a class="act" href="${canonLink()}">派生のグラフ</a></h2>
    ${nodes.length ? kindChips(nodes, key, "#/docs") : ""}
    ${t ? `<p class="sec-hint hint">「${esc(t.name)}」の設問（${esc(t.ask)}）に使えるノード。</p>` : ""}
    <ul class="kcards">${shown.map((n) => nodeCard(n, all.filter((x) => x.from.includes(n.id)))).join("") || `<li class="hint">${loadingNote() || (nodes.length ? "この種類のノードはまだありません。" : `<a href="${docLink(CANON_PATH)}">正典</a>がまだありません。`)}</li>`}</ul>`;

  // 企業ごと: 選考が進んでいる企業から。応募予定・選考中でノートがない企業には作るボタン
  const notes = notePaths()
    .map((path) => ({ path, c: noteCompany(path), doc: state.docCache.get(path) }))
    .sort((a, b) => coRank(a.path) - coRank(b.path) || docName(a.path).localeCompare(docName(b.path), "ja"));
  html += `<h2 class="sec">企業ごとのノート<span class="count">${notes.length}</span></h2><ul class="notes">${notes
    .map(({ path, c, doc }) => {
      const list = doc ? pieces(path, doc) : [];
      const sent = list.filter((x) => x.state === "sent").length;
      const ev = c && nextEvent(c);
      return `<li><a class="note-row" href="${docLink(path)}">
        ${c ? avatar(c) : '<span class="doc-icon" aria-hidden="true"></span>'}
        <span class="note-main"><span class="note-name">${esc(docName(path))}</span>
          <span class="note-meta">${c ? statePill(companyState(c)) : ""}${doc ? `<span>ES <b>${list.length}</b></span>` : ""}${sent ? `<span class="sent">提出 ${sent}</span>` : ""}</span></span>
        ${ev ? `<span class="note-next"><b>${esc(fmtDate(ev.date))}</b><span>${esc(ev.title)}</span></span>` : ""}
      </a></li>`;
    })
    .join("")}</ul>`;
  const missing = state.companies
    .filter((c) => companyState(c) === "todo" && !notePaths().includes(`notes/${c.slug}.md`))
    .sort((a, b) => STATE_RANK[companyState(a)] - STATE_RANK[companyState(b)]);
  if (missing.length) {
    html += `<details class="note-missing"><summary>ノートがない応募予定・選考中の企業<span class="count">${missing.length}</span></summary><ul>${missing
      .map((c) => `<li>${avatar(c, "sm")}<span>${esc(c.name)}</span>${statePill(companyState(c))}<button class="mini" data-newnote="${esc(c.slug)}">ノートを作る</button></li>`)
      .join("")}</ul></details>`;
  }

  // そのほか: 正典のファイル・面接・文章ルール・使い方・就活サイト
  const profile = state.docs.find((g) => g.dir === "profile")?.paths || [];
  const order = (p) => (p === CANON_PATH ? 0 : p.endsWith("面接.md") ? 1 : p.endsWith("README.md") ? 3 : 2);
  const rest = [...profile].sort((a, b) => order(a) - order(b));
  html += `<h2 class="sec">そのほかの素材</h2><ul class="doc-list">${[...rest, ...EXTRA_DOCS.map((d) => d.path)]
    .map((p) => `<li><a href="${docLink(p)}"><span class="doc-icon" aria-hidden="true"></span><span class="doc-name">${esc(p === CANON_PATH ? "正典（ファイル全体）" : docName(p))}</span></a></li>`)
    .join("")}</ul>`;
  return html;
}

// 各社のESの1行（ノードのページの「派生した各社のES」）
function pieceItem(x) {
  const c = noteCompany(x.path);
  const src = c ? `${avatar(c, "sm")}<a href="${qLink(x)}">${esc(c.name)}</a>` : `<a href="${qLink(x)}">${esc(docName(x.path))}</a>`;
  const preview = x.text.replace(/\s+/g, " ").slice(0, 80);
  const sub = [x.route && esc(x.route), x.date && esc(fmtDate(x.date))].filter(Boolean).join(" ");
  return `<li class="piece is-${x.state}${x.mine ? " is-mine" : ""}">
    <div class="piece-top"><span class="piece-src">${src}${x.mine ? '<span class="mine">本人</span>' : '<span class="tag ai" title="AIが書いた文">AI</span>'}${x.state === "sent" ? '<span class="sent">提出</span>' : `<span class="tag draft">${STATE_LABEL[x.state]}</span>`}${sub ? `<small>${sub}</small>` : ""}</span>
      ${gauge(x.chars, x.max, { small: true })}<button class="mini" data-copy="${esc(x.text)}">コピー</button></div>
    <details><summary><b class="piece-title">${esc(x.title)}</b><span class="piece-pre">${esc(preview)}</span></summary><div class="md">${x.html}</div></details>
    ${x.from.length > 1 ? `<p class="piece-eps">${x.from.map((k) => `<a class="from" href="${canonLink(k)}" title="正典のノード">元 ${esc(k)}</a>`).join("")}</p>` : ""}
  </li>`;
}

// ---------- 正典と派生 ----------
// 正典（profile/正典.md）のノードから、各社のES（ノートの情報の行の「元: K1」）への派生

const SENT_FIRST = { sent: 0, final: 0, draft: 1, old: 2 };
const derivedOf = (id) =>
  notePieces()
    .filter((x) => x.from.includes(id))
    .sort((a, b) => SENT_FIRST[a.state] - SENT_FIRST[b.state] || b.date.localeCompare(a.date) || coRank(a.path) - coRank(b.path));

// 派生の線: 左のノードの真ん中から、右の各社のESの真ん中へ。ESの付箋は高さが決まっているので、計らずに描ける
const KID_H = 52;
const KIDS_MAX = 8;
const KID_GAP = 6;
const EDGE_W = 48;
function edges(kids) {
  const h = kids.length * KID_H + (kids.length - 1) * KID_GAP;
  const y0 = h / 2;
  const paths = kids.map((x, i) => {
    const y = i * (KID_H + KID_GAP) + KID_H / 2;
    return `<path class="is-${x.state}" d="M0 ${y0} C ${EDGE_W / 2} ${y0}, ${EDGE_W / 2} ${y}, ${EDGE_W} ${y}"/>`;
  });
  return `<svg class="cg-edges" width="${EDGE_W}" height="${h}" viewBox="0 0 ${EDGE_W} ${h}" aria-hidden="true"><circle cx="2" cy="${y0}" r="3"/>${paths.join("")}</svg>`;
}

function kidItem(x) {
  const c = noteCompany(x.path);
  const fill = x.max ? Math.min(100, (x.chars / x.max) * 100) : 0;
  return `<li><a class="cg-kid is-${x.state}${x.mine ? " is-mine" : ""}" href="${qLink(x)}" title="${esc(x.title)}">
    <span class="cg-kid-top">${c ? avatar(c, "sm") : ""}<b>${esc(c ? c.name : docName(x.path))}</b><span class="cg-state">${STATE_LABEL[x.state]}${x.date ? ` ${esc(fmtDate(x.date))}` : ""}</span><span class="chars">${x.chars}${x.max ? `<small>／${x.max}</small>` : "字"}</span></span>
    <span class="cg-kid-q">${esc(x.title)}</span>
    ${x.max ? `<span class="cg-kid-bar" data-css="--fill:${fill.toFixed(0)}%" aria-hidden="true"></span>` : ""}</a></li>`;
}

function graphNode(n, total, more) {
  return `<a class="cg-node${n.open ? " is-open" : ""}" href="${canonLink(n.id)}">
    <span class="cg-node-top"><b class="canon-id">${esc(n.id)}</b><span class="kcard-kinds">${esc(n.kinds.join("・"))}</span><span class="cg-node-n">${total}</span></span>
    <span class="cg-node-name">${esc(n.name)}</span>
    ${ruler(n)}
    ${more ? `<span class="cg-node-more">ほか ${more} 件はノードのページに</span>` : ""}
  </a>`;
}

function viewCanonGraph(query) {
  const nodes = canonNodes();
  const all = notePieces();
  const key = TOPICS.some((t) => t.key === query.get("kind")) ? query.get("kind") : "";
  const shown = key ? nodes.filter((n) => n.topics.includes(key)) : nodes;
  const linked = all.filter((x) => x.from.length);
  const orphans = all.filter((x) => !x.from.length).sort((a, b) => coRank(a.path) - coRank(b.path));
  let html = `<a class="back" href="#/docs">素材</a>
    <header class="page-head"><h1 class="page-title">正典と派生</h1><p class="page-sub">左が正典のノード、右がそこから作った各社のESです。ノートで設問の情報の行に「元: K1」と書くと、線でつながります。</p>
      <p class="cg-stats"><span><b>${nodes.length}</b>ノード</span><span><b>${linked.length}</b>つながったES</span><span><b>${linked.filter((x) => x.state === "sent").length}</b>提出</span>${orphans.length ? `<span><b>${orphans.length}</b>未接続</span>` : ""}</p>
      <p class="cg-legend"><span class="cg-key is-sent">提出したES</span><span class="cg-key is-draft">下書き・以前の版</span><a class="act" href="${docLink(CANON_PATH)}">${ICONS.edit}正典のファイル</a></p></header>`;
  if (!nodes.length) return html + `<p class="hint">${loadingNote() || "正典がまだありません。"}</p>`;
  html += kindChips(nodes, key, "#/docs/canon");
  // 派生が多いノードは、提出したもの・新しいものから KIDS_MAX 枚だけ付箋にして、残りはノードのページへ
  html += `<div class="canon-graph">${shown.map((n) => {
    const all = derivedOf(n.id);
    const kids = all.slice(0, KIDS_MAX);
    const more = all.length - kids.length;
    return `<section class="cg-row${kids.length ? "" : " is-alone"}" id="cg-${esc(n.id)}">${graphNode(n, all.length, more)}${kids.length
      ? `${edges(kids)}<ul class="cg-kids">${kids.map(kidItem).join("")}</ul>`
      : '<p class="cg-none hint">派生したESはまだありません</p>'}</section>`;
  }).join("")}</div>`;
  if (orphans.length && !key) {
    html += `<details class="note-missing cg-orphans"><summary>まだ正典につないでいないES<span class="count">${orphans.length}</span></summary>
      <p class="hint">ノートで設問の情報の行に「元: K1」と書くと、上のノードの右に並びます。</p><ul class="cg-kids">${orphans.map(kidItem).join("")}</ul></details>`;
  }
  return html;
}

// 版の札。見出しに字数があれば目盛りを出す
function versionCard(n, v) {
  return `<article class="version canon-version${v.mine ? " is-mine" : ""}">
    <div class="version-top"><h3>${esc(v.head)}</h3>${v.mine ? '<span class="mine">本人</span>' : ""}
      <button class="mini primary" data-copy="${esc(v.text)}">コピー</button><a class="mini" href="${canonLink(n.id, `edit=${encodeURIComponent(v.head)}`)}">直す</a></div>
    <div class="version-gauge">${gauge(v.chars, v.limit)}</div>
    <div class="version-body">${renderMarkdown(v.body, { dir: "profile" })}</div>
    ${v.memo ? `<div class="version-memo md">${renderMarkdown(v.memo, { dir: "profile" })}</div>` : ""}
  </article>`;
}

function canonForm(n, v, isNew) {
  const head = v?.head || "";
  return `<form id="canonform" class="final-form" data-id="${esc(n.id)}" data-old="${esc(head)}">
    <h3>${isNew ? "新しい版を書く" : `${esc(head)} を直す`}</h3>
    <label>見出し（「400字」のように字数を入れると目盛りが出る）<input name="head" value="${esc(head)}" placeholder="400字" required></label>
    <label>本文<textarea name="body" class="final-text" rows="12" required>${esc(v?.body || "")}</textarea></label>
    <p class="final-count" id="final-count" aria-live="polite"></p>
    <label>メモ（本人が書いて出した文は「本人・」で始める）<input name="memo" value="${esc(v ? v.memo : `本人・${isoToday()}`)}"></label>
    <div class="final-actions"><button class="btn primary" type="submit">保存する</button><a class="btn" href="${canonLink(n.id)}">やめる</a>
      ${isNew ? "" : '<button class="btn danger" type="button" data-delversion>この版を消す</button>'}</div>
  </form>`;
}

// ノードのページ: 版（本文と字数違い）、そこから作った各社のES、事実
function viewCanonNode(id, query) {
  const doc = state.docCache.get(CANON_PATH);
  const n = canonNodes().find((x) => x.id === id);
  if (!n) return `<a class="back" href="${canonLink()}">正典と派生</a><p class="hint">${doc || !state.docs ? "このノードは見つかりません。" : "読み込み中…"}</p>`;
  const editing = query.get("edit");
  const isNew = query.has("new");
  const target = editing && n.versions.find((v) => v.head === editing);
  const kids = derivedOf(id);
  const nodes = canonNodes();
  const i = nodes.indexOf(n);
  const step = (m, label) => (m ? `<a class="mini" href="${canonLink(m.id)}" aria-label="${label}: ${esc(m.name)}">${label === "前のノード" ? "‹" : ""} ${esc(m.id)} ${label === "次のノード" ? "›" : ""}</a>` : "");
  let html = `<a class="back" href="${canonLink()}">正典と派生</a>
    <header class="page-head"><p class="canon-head-id"><b class="canon-id">${esc(n.id)}</b>${n.open ? '<span class="tag draft">未完成（【】が残っている）</span>' : ""}<span class="canon-step">${step(nodes[i - 1], "前のノード")}${step(nodes[i + 1], "次のノード")}</span></p><h1 class="page-title">${esc(n.name)}</h1>
      ${n.desc ? `<div class="page-sub md">${renderMarkdown(n.desc, { dir: "profile" })}</div>` : ""}
      <p class="theme-meta">${n.kinds.map((k) => {
        const tp = TOPICS.find((x) => x.name === k);
        return tp ? `<a class="chip" href="#/docs?kind=${tp.key}">${esc(k)}</a>` : `<span class="chip">${esc(k)}</span>`;
      }).join("")}</p></header>
    <div class="theme-layout"><div class="theme-main"><h2 class="sec">版<span class="count">${n.versions.length}</span>${isNew || target ? "" : `<a class="act" href="${canonLink(n.id, "new=1")}">${ICONS.plus}新しい版を書く</a>`}</h2>`;
  if (isNew) html += canonForm(n, null, true);
  html += n.versions.map((v) => (v === target ? canonForm(n, v, false) : versionCard(n, v))).join("");
  html += `</div><aside class="theme-refs">`;
  if (n.facts.length) {
    html += `<h2 class="sec">事実</h2><p class="sec-hint hint">ESに書く事実は、ここにあるものだけを使います。ないものは【】にします。</p>`;
    html += n.facts.map((f) => `<details class="ref fact"${f.head === "事実" ? " open" : ""}><summary>${esc(f.head)}${f.head.startsWith("まだ分からない") && n.unknown ? `<small>${n.unknown}件</small>` : ""}</summary><div class="md">${renderMarkdown(f.body, { dir: "profile" })}</div></details>`).join("");
  }
  html += `<h2 class="sec">派生した各社のES<span class="count">${kids.length}</span></h2>
    <ul class="pieces">${kids.map(pieceItem).join("") || `<li class="hint">${loadingNote() || "まだありません。各社のノートで、設問の情報の行に「元: " + esc(n.id) + "」と書くと、ここに出ます。"}</li>`}</ul>`;
  return html + `</aside></div>`;
}

export const viewCanon = (id, query = new URLSearchParams()) => (id ? viewCanonNode(decodeURIComponent(id), query) : viewCanonGraph(query));

// 版を書く欄の字数。見出しに「400字」とあれば、それと比べる
export function bindVersionCounter() {
  const form = document.getElementById("canonform");
  if (!form) return;
  const out = document.getElementById("final-count");
  const update = () => {
    const n = countChars(form.body.value);
    const limit = Number(form.head.value.match(/(\d+)字/)?.[1]) || 0;
    out.innerHTML = limit ? gauge(n, limit) : `<b>${n}</b>字`;
  };
  form.addEventListener("input", update);
  update();
  requestAnimationFrame(() => {
    form.scrollIntoView({ block: "start" });
    form.body.focus({ preventScroll: true });
  });
}

// ---------- 素材のファイル ----------

// 素材の見出しごとの区切り（行の範囲）。コードの中の # は見出しにしない
export function rawSections(text) {
  const lines = text.split("\n");
  const starts = [];
  let code = false;
  lines.forEach((l, i) => {
    if (l.trim().startsWith("```")) code = !code;
    else if (!code && /^#{2,6}\s/.test(l)) starts.push(i);
  });
  return starts.map((s, k) => ({ head: lines[s], from: s, to: k + 1 < starts.length ? starts[k + 1] : lines.length }));
}

// k 番目の見出しの節を差し替える。見出しの文が変わっていたら同じ見出しを探す
export function replaceSection(text, k, head, body) {
  const secs = rawSections(text);
  const s = secs[k]?.head === head ? secs[k] : secs.find((x) => x.head === head);
  if (!s) throw new Error("直している見出しが見つかりません。別の端末で変わったかもしれないので、最新の内容を読み込んでから直してください。");
  const lines = text.split("\n");
  lines.splice(s.from, s.to - s.from, ...body.replace(/\s+$/, "").split("\n"), "");
  return lines.join("\n");
}

const fixLink = (path, k) => `<a class="mini sec-fix" href="#/doc/${encodeURIComponent(path)}/edit?sec=${k}">直す</a>`;

// ESの設問のカード
function questionCard(path, q) {
  const stamp = q.state === "sent" ? `<span class="sent">提出${q.date ? ` ${esc(fmtDate(q.date))}` : ""}</span>` : `<span class="tag draft">${STATE_LABEL[q.state]}</span>`;
  const nodes = canonNodes();
  const from = q.from.map((k) => {
    const n = nodes.find((x) => x.id === k);
    return `<a class="from" href="${canonLink(k)}" title="正典のノード"><b>${esc(k)}</b>${n ? esc(n.name.replace(/（.*$/, "")) : ""}</a>`;
  }).join("");
  return `<article class="es-card is-${q.state}${q.mine ? " is-mine" : ""}" id="s-${q.k}" data-sec="${q.k}">
    <div class="es-top">${stamp}${q.kind ? `<span class="es-kind">${esc(q.kind)}</span>` : ""}${q.route ? `<span class="es-route">${esc(q.route)}</span>` : ""}
      <span class="es-who">${q.mine ? '<span class="mine">本人</span>' : '<span class="tag ai" title="AIが書いた文">AI</span>'}</span></div>
    <h3 class="es-q">${inline(q.title)}</h3>
    ${q.fields.length >= 2
      ? `<ol class="es-fields">${q.fields.map((f) => `<li class="es-field">
          ${f.label ? `<p class="es-field-label">${inline(f.label)}</p>` : ""}
          <div class="es-field-text">${esc(f.text).replace(/\n/g, "<br>") || '<span class="faint">（空欄）</span>'}</div>
          <div class="es-field-foot">${gauge(f.chars, f.max, { small: true })}${f.text ? `<button class="mini" data-copy="${esc(f.text)}">コピー</button>` : ""}</div></li>`).join("")}</ol>`
      : `<div class="es-gauge">${gauge(q.chars, q.max)}${q.limit && !q.max ? `<small class="faint">${esc(q.limit)}</small>` : ""}</div>
    <div class="es-body md">${q.html}</div>`}
    <div class="es-foot"><span class="es-from">${from || '<span class="faint">正典につないでいない</span>'}</span>
      <button class="mini primary" data-copy="${esc(q.text)}">コピー</button>${fixLink(path, q.k)}</div>
    ${q.memo ? `<details class="es-memo"><summary>補足のメモ</summary><div class="md">${q.memo}</div></details>` : ""}
  </article>`;
}

// 見出しと、その下の文字数・コピー・直す
function secHead(path, s, dir, id) {
  const text = textOf(s.blocks);
  const title = s.head.text.replace(/（\d+字）$/, "");
  const lv = s.head.level + 1;
  const attrs = ` id="${id}" data-sec="${s.k}"`;
  const isAnswer = s.blocks.some((b) => b.type === "meta") && countChars(text) > 0;
  if (countChars(text) >= MIN_CHARS || isAnswer) {
    return `<div class="sec-head"${attrs}><h${lv}>${inline(title, { dir })}</h${lv}>
      <span class="chars">${countChars(text)}字</span>
      <button class="mini" data-copy="${esc(text)}">コピー</button>${fixLink(path, s.k)}</div>`;
  }
  return `<div class="sec-head plain"${attrs}><h${lv}>${inline(title, { dir })}</h${lv}>${fixLink(path, s.k)}</div>`;
}

// 企業のノート: 章（企業研究・ES・面接・参考）のタブと、ESの設問ごとのカード
function viewNote(path, doc, c) {
  const secs = sectionsOf(doc, "notes");
  const chapters = secs.filter((s) => s.head?.level === 2);
  const qs = pieces(path, doc);
  const sent = qs.filter((x) => x.state === "sent").length;
  const tabs = chapters.length >= 2
    ? `<nav class="note-tabs" aria-label="章">${chapters.map((s) => `<button data-jump="s-${s.k}">${esc(s.head.text)}${s.head.text === "ES" ? `<span>${qs.length}</span>` : ""}</button>`).join("")}</nav>`
    : "";
  let html = `<a class="back" href="#/docs">素材</a>
    ${c ? `<a class="doc-co" href="#/c/${esc(c.slug)}">${avatar(c)}<span class="doc-co-name">${esc(c.name)}</span>${statePill(companyState(c))}<span class="doc-co-go">企業ページ</span></a>` : ""}
    <div class="doc-head"><span class="doc-path">${esc(path)}${doc.offline ? "（端末の控え）" : ""}${qs.length ? `<span class="note-count">ES ${qs.length}${sent ? `・提出 ${sent}` : ""}</span>` : ""}</span><a class="icon-btn" href="#/doc/${encodeURIComponent(path)}/edit" aria-label="ノート全体を直す">${ICONS.edit}</a></div>
    ${tabs}<article class="md note-body">`;
  let h2 = null;
  for (const s of secs) {
    if (!s.head) {
      html += s.blocks.map((b) => b.html).join("");
      continue;
    }
    if (s.head.level === 2) {
      h2 = s.head.text;
      html += `<div class="sec-head chapter" id="s-${s.k}" data-sec="${s.k}"><h3>${inline(s.head.text)}</h3>${fixLink(path, s.k)}</div>` + s.blocks.map((b) => b.html).join("");
      continue;
    }
    const q = h2 === "ES" && s.head.level === 3 ? questionOf(path, s) : null;
    if (q) html += questionCard(path, q);
    else if (h2 === "ES" && s.head.level === 3) html += `<div class="es-group" id="s-${s.k}" data-sec="${s.k}"><h4>${inline(s.head.text)}</h4>${fixLink(path, s.k)}</div>` + s.blocks.map((b) => b.html).join("");
    else html += secHead(path, s, "notes", `s-${s.k}`) + s.blocks.map((b) => b.html).join("");
  }
  return html + `</article>`;
}

export function viewDoc(path, doc) {
  const c = noteCompany(path);
  if (path.startsWith("notes/")) return viewNote(path, doc, c);
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const secs = sectionsOf(doc, dir);
  // 目次: 見出しが多い素材だけ。大見出し（##）が3つ以上あれば大見出しだけ、なければ小見出し（###）まで
  const top = secs.filter((s) => s.head && s.head.level === 2);
  const heads = top.length >= 3 ? top : secs.filter((s) => s.head && s.head.level <= 3);
  const toc = heads.length >= 3
    ? `<nav class="toc" aria-label="目次">${heads.map((s) => `<button class="${s.head.level === 3 ? "sub" : ""}" data-jump="s-${s.k}">${esc(s.head.text.replace(/（\d+字）$/, ""))}</button>`).join("")}</nav>`
    : "";
  let html = `
    <a class="back" href="${path === CANON_PATH ? canonLink() : "#/docs"}">${path === CANON_PATH ? "正典と派生" : "素材"}</a>
    <div class="doc-head"><span class="doc-path">${esc(path)}${doc.offline ? "（端末の控え）" : ""}</span><a class="icon-btn" href="#/doc/${encodeURIComponent(path)}/edit" aria-label="ファイル全体を直す">${ICONS.edit}</a></div>
    <div class="doc-layout${toc ? " has-toc" : ""}">
    ${toc}
    <article class="md">`;
  for (const s of secs) {
    if (s.head) html += secHead(path, s, dir, `s-${s.k}`);
    html += s.blocks.map((b) => b.html).join("");
  }
  return html + `</article></div>`;
}

export function viewDocEdit(path, doc, query) {
  // ?sec=k なら、k 番目の見出しの節だけを直す
  const k = query?.has("sec") ? Number(query.get("sec")) : -1;
  const sec = k >= 0 ? rawSections(doc.text)[k] : null;
  const back = sec ? `#/doc/${encodeURIComponent(path)}?at=${k}` : `#/doc/${encodeURIComponent(path)}`;
  const text = sec ? doc.text.split("\n").slice(sec.from, sec.to).join("\n").replace(/\s+$/, "") : doc.text;
  return `
    <a class="back" href="${back}">${esc(docName(path))}</a>
    <form id="docedit" data-path="${esc(path)}"${sec ? ` data-sec="${k}" data-head="${esc(sec.head)}"` : ""}>
      <div class="doc-head"><span class="doc-path">${sec ? `<b>${esc(sec.head.replace(/^#+\s*/, ""))}</b> だけを直す <a class="act" href="#/doc/${encodeURIComponent(path)}/edit">${ICONS.edit}ファイル全体を直す</a>` : esc(path)}</span><span class="chars" id="doc-count"></span></div>
      <textarea name="text" class="doc-text${sec ? " is-section" : ""}" spellcheck="false">${esc(text)}</textarea>
      <p class="hint">文字を選択すると、選択した部分の文字数（空白・改行を除く）が上に出ます。</p>
      <div class="final-actions"><button class="btn primary" type="submit">保存する</button><a class="btn" href="${back}">やめる</a></div>
    </form>`;
}

export function bindDocCounter() {
  const ta = document.querySelector(".doc-text");
  const out = document.getElementById("doc-count");
  const update = () => {
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    out.textContent = sel ? `選択 ${countChars(sel)}字` : `全体 ${countChars(ta.value)}字`;
  };
  ["input", "select", "keyup", "mouseup", "touchend"].forEach((ev) => ta.addEventListener(ev, update));
  document.addEventListener("selectionchange", update);
  update();
}
