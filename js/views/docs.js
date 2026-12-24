// 画面: 素材（正典と派生・企業のノート・そのほかの素材）

import { CANON_PATH, EXTRA_DOCS, STATE_RANK, TOPICS } from "../config.js";
import { canonNodes, inNode, nodeIdOf, parseFrom } from "../canon.js";
import { fmtDate } from "../dates.js";
import { countChars, esc, inline, parseMarkdown, plain, renderMarkdown } from "../md.js";
import { bySlug, companyState } from "../model.js";
import { ICONS, statePill } from "../parts.js";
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

// ノートを見出しごとに区切る。k は見出しの通し番号（「?at=k」でそこへ移る）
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

// ---------- 字数 ----------
// 数字だけ。上限があれば「283／400字」、超えたら超えた字数を添える
export function charCount(n, max) {
  if (!max) return `<span class="chars"><b>${n}</b>字</span>`;
  const over = n > max;
  return `<span class="chars${over ? " is-over" : ""}"><b>${n}</b><small>／${max}字</small>${over ? `<em>${n - max}字オーバー</em>` : ""}</span>`;
}

// ---------- 素材 ----------

// 設問の種類で正典を絞り込む札
function kindChips(nodes, key, base) {
  const chip = (k, label, n) => `<a class="chip" href="${base}${k ? `?kind=${k}` : ""}"${k === key ? ' aria-current="true"' : ""}>${esc(label)}<span>${n}</span></a>`;
  return `<nav class="chips kind-chips" aria-label="設問の種類">${chip("", "すべて", nodes.length)}${TOPICS.map((t) => chip(t.key, t.name, nodes.filter((n) => n.topics.includes(t.key)).length)).join("")}</nav>`;
}

function nodeCard(n, kids) {
  const sent = kids.filter((x) => x.state === "sent").length;
  return `<li><a class="kcard" href="${canonLink(n.id)}">
    <b class="canon-id">${esc(n.id)}</b>
    <span class="kcard-body"><span class="kcard-name">${esc(n.name)}</span><span class="kcard-kinds">${n.kinds.map((k) => `<span>${esc(k)}</span>`).join("")}</span></span>
    <span class="kcard-foot"><span>事実 <b>${n.facts.length}</b></span><span${sent ? ` title="うち提出 ${sent}"` : ""}>派生 <b>${kids.length}</b></span></span>
  </a></li>`;
}

export function viewDocs(query = new URLSearchParams()) {
  let html = `<header class="page-head"><h1 class="page-title">素材</h1></header>`;
  if (!state.docs) return html + `<p class="hint">読み込み中…</p>`;
  const key = TOPICS.some((t) => t.key === query.get("kind")) ? query.get("kind") : "";
  const nodes = canonNodes();
  const all = notePieces();
  const shown = key ? nodes.filter((n) => n.topics.includes(key)) : nodes;
  const t = TOPICS.find((x) => x.key === key);

  html += `<div class="docs-grid"><section class="docs-canon"><h2 class="sec">正典<span class="count">${nodes.length}</span><a class="act" href="${canonLink()}">派生のグラフ</a></h2>
    <p class="hint">ESの元になる事実です。項目ごとにラベル（K1-A など）を付け、それを使った各社のESとつないでいます。</p>
    ${nodes.length ? kindChips(nodes, key, "#/docs") : ""}
    ${t ? `<p class="sec-hint hint">「${esc(t.name)}」の設問（${esc(t.ask)}）に使えるノード。</p>` : ""}
    <ul class="kcards">${shown.map((n) => nodeCard(n, all.filter((x) => inNode(x.from, n.id)))).join("") || `<li class="hint">${loadingNote() || (nodes.length ? "この種類のノードはまだありません。" : `<a href="${docLink(CANON_PATH)}">正典</a>がまだありません。`)}</li>`}</ul></section>`;

  // 企業ごと: 選考が進んでいる企業から。応募予定・選考中でノートがない企業には作るボタン
  const notes = notePaths()
    .map((path) => ({ path, c: noteCompany(path), doc: state.docCache.get(path) }))
    .sort((a, b) => coRank(a.path) - coRank(b.path) || docName(a.path).localeCompare(docName(b.path), "ja"));
  html += `<section class="docs-notes"><h2 class="sec">企業ごとのノート<span class="count">${notes.length}</span></h2><ul class="notes">${notes
    .map(({ path, c, doc }) => {
      const list = doc ? pieces(path, doc) : [];
      const sent = list.filter((x) => x.state === "sent").length;
      const s = c ? companyState(c) : "";
      return `<li><a class="note-row" href="${docLink(path)}">
        <span class="note-name">${esc(docName(path))}</span>${s === "todo" || s === "offer" ? statePill(s) : ""}
        <span class="note-meta">${list.length ? `ES <b>${list.length}</b>${sent ? `<span class="sent">提出 ${sent}</span>` : ""}` : doc ? "企業研究のみ" : ""}</span>
      </a></li>`;
    })
    .join("")}</ul>`;

  // そのほか: 正典のファイル・面接・文章ルール・使い方・就活サイト
  const profile = state.docs.find((g) => g.dir === "profile")?.paths || [];
  const order = (p) => (p === CANON_PATH ? 0 : p.endsWith("面接.md") ? 1 : p.endsWith("README.md") ? 3 : 2);
  const rest = [...profile].sort((a, b) => order(a) - order(b));
  html += `<h2 class="sec">そのほかの素材</h2><ul class="doc-list">${[...rest, ...EXTRA_DOCS.map((d) => d.path)]
    .map((p) => `<li><a href="${docLink(p)}">${ICONS.doc}<span class="doc-name">${esc(p === CANON_PATH ? "正典（ファイル全体）" : docName(p))}</span></a></li>`)
    .join("")}</ul></section></div>`;
  return html;
}

// 正典の事実への札（ラベルだけ。項目の名前は title に）
const factOf = (k) => canonNodes().find((n) => n.id === nodeIdOf(k))?.facts.find((f) => f.id === k);
const fromLink = (k) => `<a class="from" href="${canonLink(k)}" title="${esc(factOf(k)?.name || "正典のノード")}">${esc(k)}</a>`;

// 各社のESの1行（ノードのページの「派生した各社のES」）
function pieceItem(x) {
  const c = noteCompany(x.path);
  const src = c ? `<a href="${qLink(x)}">${esc(c.name)}</a>` : `<a href="${qLink(x)}">${esc(docName(x.path))}</a>`;
  const preview = x.text.replace(/\s+/g, " ").slice(0, 80);
  const sub = [x.route && esc(x.route), x.date && esc(fmtDate(x.date))].filter(Boolean).join(" ");
  return `<li class="piece is-${x.state}">
    <div class="piece-top"><span class="piece-src">${src}${x.state === "sent" ? '<span class="sent">提出</span>' : `<span class="tag-draft">${STATE_LABEL[x.state]}</span>`}${sub ? `<small>${sub}</small>` : ""}</span>
      ${charCount(x.chars, x.max)}<button class="btn small copy" data-copy="${esc(x.text)}">${ICONS.copy}コピー</button></div>
    <details><summary><b class="piece-title">${esc(x.title)}</b><span class="piece-pre">${esc(preview)}</span></summary><div class="md">${x.html}</div></details>
    <p class="piece-eps">${x.from.map(fromLink).join("")}</p>
  </li>`;
}

// ---------- 正典と派生 ----------
// 正典（profile/正典.md）のノードから、各社のES（ノートの情報の行の「元: K1-A」）への派生

const SENT_FIRST = { sent: 0, final: 0, draft: 1, old: 2 };
const derivedOf = (id) =>
  notePieces()
    .filter((x) => inNode(x.from, id))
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

// node を渡すと、そのノードのどの事実を使ったか（A・C・E）を添える
function kidItem(x, node = "") {
  const c = noteCompany(x.path);
  const used = node ? x.from.filter((k) => nodeIdOf(k) === node && k !== node).map((k) => k.split("-")[1]).join("・") : "";
  return `<li><a class="cg-kid is-${x.state}" href="${qLink(x)}" title="${esc(x.title)}">
    <span class="cg-kid-top"><b>${esc(c ? c.name : docName(x.path))}</b><span class="cg-state">${STATE_LABEL[x.state]}${x.date ? ` ${esc(fmtDate(x.date))}` : ""}</span><span class="chars">${x.chars}${x.max ? `<small>／${x.max}</small>` : "字"}</span></span>
    <span class="cg-kid-sub"><span class="cg-kid-q">${esc(x.title)}</span>${used ? `<span class="cg-kid-facts">${esc(used)}</span>` : ""}</span></a></li>`;
}

function graphNode(n, total, more) {
  return `<a class="cg-node" href="${canonLink(n.id)}">
    <span class="cg-node-top"><b class="canon-id">${esc(n.id)}</b><span class="kcard-kinds">${n.kinds.map((k) => `<span>${esc(k)}</span>`).join("")}</span><span class="cg-node-n">${total}</span></span>
    <span class="cg-node-name">${esc(n.name)}</span>
    <span class="cg-node-lens">事実 ${n.facts.length}項目</span>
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
    <header class="page-head"><h1 class="page-title">正典と派生</h1><p class="page-sub">左が正典のノード、右がその事実から作った各社のESです。ESの右下の文字は、使った事実の項目（A なら K1-A）です。</p>
      <p class="cg-stats"><span><b>${nodes.length}</b>ノード</span><span><b>${linked.length}</b>つながったES</span><span><b>${linked.filter((x) => x.state === "sent").length}</b>提出</span>${orphans.length ? `<span><b>${orphans.length}</b>未接続</span>` : ""}</p>
      <p class="cg-legend"><span class="cg-key is-sent">提出したES</span><span class="cg-key is-draft">下書き・以前の版</span><a class="act" href="${docLink(CANON_PATH)}">${ICONS.doc}正典のファイル</a></p></header>`;
  if (!nodes.length) return html + `<p class="hint">${loadingNote() || "正典がまだありません。"}</p>`;
  html += kindChips(nodes, key, "#/docs/canon");
  // 派生が多いノードは、提出したもの・新しいものから KIDS_MAX 枚だけ付箋にして、残りはノードのページへ
  html += `<div class="canon-graph">${shown.map((n) => {
    const all = derivedOf(n.id);
    const kids = all.slice(0, KIDS_MAX);
    const more = all.length - kids.length;
    return `<section class="cg-row${kids.length ? "" : " is-alone"}" id="cg-${esc(n.id)}">${graphNode(n, all.length, more)}${kids.length
      ? `${edges(kids)}<ul class="cg-kids">${kids.map((x) => kidItem(x, n.id)).join("")}</ul>`
      : '<p class="cg-none hint">派生したESはまだありません。</p>'}</section>`;
  }).join("")}</div>`;
  if (orphans.length && !key) {
    html += `<details class="note-missing cg-orphans"><summary>まだ正典につないでいないES<span class="count">${orphans.length}</span></summary>
      <p class="hint">ノートで設問の情報の行に「元: K1-A」と書くと、上のノードの右に並びます。</p><ul class="cg-kids">${orphans.map((x) => kidItem(x)).join("")}</ul></details>`;
  }
  return html;
}

// 事実の項目の札: ラベル・事実・出典や注意・その事実を使った各社のES
function factCard(f, kids) {
  const used = kids.filter((x) => x.from.includes(f.id));
  return `<article class="fact" id="${esc(f.id)}">
    <h3 class="fact-head"><b class="fact-id">${esc(f.id)}</b>${esc(f.name)}</h3>
    <div class="md fact-body">${renderMarkdown(f.body, { dir: "profile" })}</div>
    ${f.notes.length ? `<dl class="fact-notes">${f.notes.map((n) => `<div${n.type === "未確認" ? ' class="is-ask"' : ""}><dt>${esc(n.type || "メモ")}</dt><dd class="md">${inline(n.text, { dir: "profile" })}</dd></div>`).join("")}</dl>` : ""}
    ${used.length ? `<details class="fact-used"><summary>この事実を使ったES<span class="count">${used.length}</span></summary><ul class="cg-kids">${used.map((x) => kidItem(x)).join("")}</ul></details>` : ""}
  </article>`;
}

// ノードのページ: 事実の項目と、そこから作った各社のES
function viewCanonNode(id) {
  const nodes = canonNodes();
  const n = nodes.find((x) => x.id === id);
  if (!n) return `<a class="back" href="${canonLink()}">正典と派生</a><p class="hint">${nodes.length || !state.docs ? "このノードは見つかりません。" : "読み込み中…"}</p>`;
  const kids = derivedOf(id);
  const i = nodes.indexOf(n);
  const step = (m, label) => (m ? `<a class="btn small" href="${canonLink(m.id)}" aria-label="${label}: ${esc(m.name)}">${label === "前のノード" ? "‹" : ""} ${esc(m.id)} ${label === "次のノード" ? "›" : ""}</a>` : "");
  return `<a class="back" href="${canonLink()}">正典と派生</a>
    <header class="page-head"><p class="canon-head-id"><b class="canon-id">${esc(n.id)}</b><span class="canon-step">${step(nodes[i - 1], "前のノード")}${step(nodes[i + 1], "次のノード")}</span></p><h1 class="page-title">${esc(n.name)}</h1>
      ${n.desc ? `<div class="page-sub md">${renderMarkdown(n.desc, { dir: "profile" })}</div>` : ""}
      <p class="theme-meta">${n.kinds.map((k) => {
        const tp = TOPICS.find((x) => x.name === k);
        return tp ? `<a class="chip" href="#/docs?kind=${tp.key}">${esc(k)}</a>` : `<span class="chip">${esc(k)}</span>`;
      }).join("")}</p></header>
    <div class="theme-layout"><div class="theme-main"><h2 class="sec">事実<span class="count">${n.facts.length}</span>${n.unknown ? `<small class="fact-ask">未確認 ${n.unknown}件</small>` : ""}</h2>
      ${n.facts.map((f) => factCard(f, kids)).join("")}</div>
    <aside class="theme-refs"><h2 class="sec">派生した各社のES<span class="count">${kids.length}</span></h2>
      <ul class="pieces">${kids.map(pieceItem).join("") || `<li class="hint">${loadingNote() || `まだありません。各社のノートで、設問の情報の行に「元: ${esc(n.id)}-A」のように書くと、ここに出ます。`}</li>`}</ul></aside></div>`;
}

export const viewCanon = (id, query = new URLSearchParams()) => (id ? viewCanonNode(nodeIdOf(decodeURIComponent(id))) : viewCanonGraph(query));

// ---------- 素材のファイル ----------

// ESの設問のカード。閉じているときは設問と状態・字数とコピー、開くと文章が出る（欄がいくつもある設問のコピーは欄ごとに）
function questionCard(q) {
  const stamp = q.state === "sent" ? `<span class="sent">提出${q.date ? ` ${esc(fmtDate(q.date))}` : ""}</span>` : `<span class="tag-draft">${STATE_LABEL[q.state]}</span>`;
  const from = q.from.map((k) => {
    const name = (factOf(k) || canonNodes().find((n) => n.id === k))?.name || "";
    return `<a class="from" href="${canonLink(k)}" title="正典の事実"><b>${esc(k)}</b>${esc(name.replace(/（.*$/, ""))}</a>`;
  }).join("");
  const multi = q.fields.length >= 2;
  const size = multi ? `<span class="chars">${q.fields.length}欄</span>` : q.chars ? charCount(q.chars, q.max) : q.html ? "" : '<span class="faint">文面なし</span>';
  return `<details class="es-card is-${q.state}" id="s-${q.k}" data-sec="${q.k}">
    <summary><span class="es-q">${inline(q.title)}</span>
      <span class="es-top">${stamp}${q.kind ? `<span class="es-kind">${esc(q.kind)}</span>` : ""}${q.route ? `<span class="es-route">${esc(q.route)}</span>` : ""}<span class="es-size">${size}</span></span>
      ${q.text && !multi ? `<button type="button" class="btn small copy" data-copy="${esc(q.text)}" aria-label="この設問の文章をコピー">${ICONS.copy}コピー</button>` : ""}</summary>
    <div class="es-open">
    ${multi
      ? `<ol class="es-fields">${q.fields.map((f) => `<li class="es-field">
          ${f.label ? `<p class="es-field-label">${inline(f.label)}</p>` : ""}
          <div class="es-field-text">${esc(f.text).replace(/\n/g, "<br>") || '<span class="faint">（空欄）</span>'}</div>
          <div class="es-field-foot">${charCount(f.chars, f.max)}${f.text ? `<button class="btn small copy" data-copy="${esc(f.text)}">${ICONS.copy}コピー</button>` : ""}</div></li>`).join("")}</ol>`
      : q.html ? `<div class="es-body md">${q.html}</div>` : ""}
    <div class="es-foot"><span class="es-from">${from || '<span class="faint">正典につないでいない</span>'}</span>
      </div>
    ${q.memo ? `<div class="es-memo md">${q.memo}</div>` : ""}
    </div>
  </details>`;
}

// 見出しと、その下の文字数・コピー
function secHead(s, dir, id) {
  const text = textOf(s.blocks);
  const title = s.head.text.replace(/（\d+字）$/, "");
  const lv = s.head.level + 1;
  const attrs = ` id="${id}" data-sec="${s.k}"`;
  const isAnswer = s.blocks.some((b) => b.type === "meta") && countChars(text) > 0;
  if (countChars(text) >= MIN_CHARS || isAnswer) {
    return `<div class="sec-head"${attrs}><h${lv}>${inline(title, { dir })}</h${lv}>
      <span class="chars">${countChars(text)}字</span>
      <button class="btn small copy" data-copy="${esc(text)}">${ICONS.copy}コピー</button></div>`;
  }
  return `<div class="sec-head plain"${attrs}><h${lv}>${inline(title, { dir })}</h${lv}></div>`;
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
    <header class="page-head note-head"><h1 class="page-title">${esc(docName(path))}</h1>
      ${qs.length ? `<span class="note-count">ES ${qs.length}問${sent ? `<span class="sent">提出 ${sent}</span>` : ""}</span>` : ""}
      ${c ? `<a class="btn small doc-co" href="#/c/${esc(c.slug)}">企業ページ</a>` : ""}</header>
    ${doc.offline ? '<p class="hint">端末の控えを表示しています。</p>' : ""}
    ${tabs}<article class="md note-body">`;
  let h2 = null;
  for (const s of secs) {
    if (!s.head) {
      // ファイルの題（企業の名前）は上の見出しと重なるので出さない
      html += s.blocks.filter((b) => b.type !== "h").map((b) => b.html).join("");
      continue;
    }
    if (s.head.level === 2) {
      h2 = s.head.text;
      const es = h2 === "ES" && qs.length ? '<button class="btn small es-all" data-esall>すべて開く</button>' : "";
      html += `<div class="sec-head chapter" id="s-${s.k}" data-sec="${s.k}"><h3>${inline(s.head.text)}</h3>${es}</div>` + s.blocks.map((b) => b.html).join("");
      continue;
    }
    const q = h2 === "ES" && s.head.level === 3 ? questionOf(path, s) : null;
    if (q) html += questionCard(q);
    else if (h2 === "ES" && s.head.level === 3) html += `<div class="es-group" id="s-${s.k}" data-sec="${s.k}"><h4>${inline(s.head.text)}</h4></div>` + s.blocks.map((b) => b.html).join("");
    else html += secHead(s, "notes", `s-${s.k}`) + s.blocks.map((b) => b.html).join("");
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
    <header class="page-head"><h1 class="page-title">${esc(docName(path))}</h1></header>
    ${doc.offline ? '<p class="hint">端末の控えを表示しています。</p>' : ""}
    <div class="doc-layout${toc ? " has-toc" : ""}">
    ${toc}
    <article class="md">`;
  for (const s of secs) {
    // 正典は事実のデータなので、見出しに字数・コピーを付けない
    if (s.head) html += secHead(path === CANON_PATH ? { ...s, blocks: [] } : s, dir, `s-${s.k}`);
    html += s.blocks.filter((b) => s.head || b.type !== "h").map((b) => b.html).join("");
  }
  return html + `</article></div>`;
}
