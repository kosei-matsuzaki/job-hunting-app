// 画面: 素材（正典と派生・企業のノート・そのほかの素材）

import { CANON_GROUPS, CANON_PATH, EXTRA_DOCS, STATE_RANK } from "../config.js";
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

function nodeCard(n, kids) {
  const sent = kids.filter((x) => x.state === "sent").length;
  return `<li><a class="kcard" href="${canonLink(n.id)}">
    <b class="canon-id">${esc(n.id)}</b>
    <span class="kcard-name">${esc(n.name)}</span>
    <span class="kcard-foot"><span>事実 <b>${n.facts.length}</b></span><span${sent ? ` title="うち提出 ${sent}"` : ""}>ES <b>${kids.length}</b></span></span>
  </a></li>`;
}

export function viewDocs() {
  let html = `<header class="page-head"><h1 class="page-title">素材</h1></header>`;
  if (!state.docs) return html + `<p class="hint">読み込み中…</p>`;
  const nodes = canonNodes();
  const all = notePieces();
  const groups = [...CANON_GROUPS, { name: "", hint: "" }]
    .map((g) => ({ ...g, nodes: nodes.filter((n) => (g.name ? n.group === g.name : !CANON_GROUPS.some((x) => x.name === n.group))) }))
    .filter((g) => g.nodes.length);

  html += `<div class="docs-grid"><section class="docs-canon"><h2 class="sec">正典<span class="count">${nodes.length}</span><a class="act" href="${canonLink()}">派生のグラフ</a></h2>
    <p class="hint">ESの元になる事実です。項目ごとにラベル（K1-A など）を付け、それを使った各社のESとつないでいます。</p>
    ${groups.map((g) => `<h3 class="kgroup">${esc(g.name || "分類なし")}<small>${esc(g.hint)}</small></h3>
    <ul class="kcards">${g.nodes.map((n) => nodeCard(n, all.filter((x) => inNode(x.from, n.id)))).join("")}</ul>`).join("") || `<p class="hint">${loadingNote() || `<a href="${docLink(CANON_PATH)}">正典</a>がまだありません。`}</p>`}</section>`;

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

const factOf = (k) => canonNodes().find((n) => n.id === nodeIdOf(k))?.facts.find((f) => f.id === k);

// ---------- 正典と派生 ----------
// 正典（profile/正典.md）のノードから、各社のES（ノートの情報の行の「元: K1-A」）への派生

const SENT_FIRST = { sent: 0, final: 0, draft: 1, old: 2 };
const derivedOf = (id) =>
  notePieces()
    .filter((x) => inNode(x.from, id))
    .sort((a, b) => SENT_FIRST[a.state] - SENT_FIRST[b.state] || b.date.localeCompare(a.date) || coRank(a.path) - coRank(b.path));

// ESの付箋。会社・状態・字数と、設問
function kidItem(x) {
  const c = noteCompany(x.path);
  return `<li><a class="cg-kid is-${x.state}" href="${qLink(x)}" title="${esc(x.title)}">
    <span class="cg-kid-top"><b>${esc(c ? c.name : docName(x.path))}</b>${kidState(x)}${kidChars(x)}</span>
    <span class="cg-kid-sub"><span class="cg-kid-q">${esc(x.title)}</span></span></a></li>`;
}
const kidState = (x) => `<span class="cg-state">${STATE_LABEL[x.state]}${x.date ? ` ${esc(fmtDate(x.date))}` : ""}</span>`;
const kidChars = (x) => `<span class="chars">${x.chars}${x.max ? `<small>／${x.max}</small>` : "字"}</span>`;

// グラフの高さはどれも決まっているので、画面を計らずに線の位置を出せる
const KID_H = 52;
const KID_GAP = 6;
const NODE_H = 46;
const NODE_GAP = 10;
const nodesOf = (x) => [...new Set(x.from.map(nodeIdOf))];
// 「K5-B・K5-D・K16-A」→「K5-B・D K16-A」
const factsText = (from) => nodesOf({ from }).map((id) => [id, from.filter((k) => nodeIdOf(k) === id && k !== id).map((k) => k.split("-")[1]).join("・")].filter(Boolean).join("-")).join(" ");

// 左のノードを、中心にしたESのまとまりの先頭にそろえる（なければ、つながるESの高さの平均）。並びはそのまま、重ならないように上下へずらす
function placeNodes(ids, kids, top, height) {
  const step = NODE_H + NODE_GAP;
  const ys = ids.map((id) => {
    const yOf = (i) => top + i * (KID_H + KID_GAP) + (KID_H - NODE_H) / 2;
    const first = kids.findIndex((x) => nodesOf(x)[0] === id);
    if (first >= 0) return yOf(first);
    const linked = kids.map((x, i) => (inNode(x.from, id) ? yOf(i) : null)).filter((y) => y !== null);
    return linked.reduce((a, b) => a + b, 0) / linked.length;
  });
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + step : 0);
  for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i === ys.length - 1 ? height - NODE_H : ys[i + 1] - step);
  return ys.map(Math.round);
}

// 左に正典のノード、右にES。ESから、使っているノードすべてに線を引く
function graph(nodes, list, oneCompany) {
  // 線が混み合わないように、中心にしたノード（「元」の先頭）の順に並べる。ノードは素材の画面と同じ分類の順
  const ordered = [...CANON_GROUPS.flatMap((g) => nodes.filter((n) => n.group === g.name)), ...nodes.filter((n) => !CANON_GROUPS.some((g) => g.name === n.group))];
  const rank = (id) => ordered.findIndex((n) => n.id === id);
  const kids = [...list].sort((a, b) => {
    const [p, q] = [nodesOf(a), nodesOf(b)];
    return rank(p[0]) - rank(q[0]) || rank(p[1]) - rank(q[1]) || coRank(a.path) - coRank(b.path) || a.path.localeCompare(b.path) || a.k - b.k;
  });
  const used = ordered.filter((n) => kids.some((x) => inNode(x.from, n.id)));
  const kidsH = kids.length * (KID_H + KID_GAP) - KID_GAP;
  const h = Math.max(kidsH, used.length * (NODE_H + NODE_GAP) - NODE_GAP);
  const top = Math.round((h - kidsH) / 2);
  const ys = placeNodes(used.map((n) => n.id), kids, top, h);
  const links = kids.flatMap((x, i) => nodesOf(x).map((id, j) => ({ x, i, id, main: j === 0, n: used.findIndex((u) => u.id === id) })).filter((l) => l.n >= 0));
  const path = (l) => {
    const a = ys[l.n] + NODE_H / 2;
    const b = top + l.i * (KID_H + KID_GAP) + KID_H / 2;
    return `<path class="is-${l.x.state}${l.main ? " is-main" : ""}" data-k="${l.id}" data-es="${l.i}" d="M0 ${a} C 50 ${a}, 50 ${b}, 100 ${b}"/>`;
  };
  return `<div class="canon-graph" data-graph>
    <ul class="cg-nodes" data-css="height:${h}px">${used.map((n, i) => `<li data-css="top:${ys[i]}px"><a class="cg-node" data-k="${esc(n.id)}" href="${canonLink(n.id)}" title="${esc(n.name)}"><span class="cg-node-top"><b>${esc(n.id)}</b><span class="cg-node-n">${links.filter((l) => l.id === n.id).length}</span></span><span class="cg-node-name">${esc(n.name)}</span></a></li>`).join("")}</ul>
    <svg class="cg-edges" data-css="height:${h}px" viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true">${[...links].sort((a, b) => a.main - b.main).map(path).join("")}</svg>
    <ul class="cg-kids" data-css="padding-top:${top}px">${kids.map((x, i) => {
      const c = noteCompany(x.path);
      return `<li><a class="cg-kid is-${x.state}" data-es="${i}" href="${qLink(x)}" title="${esc(x.title)}">
        <b class="cg-kid-title">${esc(x.title)}</b>
        <span class="cg-kid-sub">${oneCompany ? "" : `<span class="cg-kid-co">${esc(c ? c.name : docName(x.path))}</span>`}${kidState(x)}<span class="cg-kid-facts">${esc(factsText(x.from))}</span></span></a></li>`;
    }).join("")}</ul></div>`;
}

function viewCanonGraph(query) {
  const nodes = canonNodes();
  const all = notePieces();
  const slugOf = (x) => x.path.split("/").pop().replace(/\.md$/, "");
  const companies = [...new Set(all.map((x) => x.path))]
    .sort((a, b) => coRank(a) - coRank(b) || docName(a).localeCompare(docName(b), "ja"))
    .map((path) => ({ path, slug: slugOf({ path }), n: all.filter((x) => x.path === path).length }));
  const co = companies.find((c) => c.slug === query.get("co"));
  const list = co ? all.filter((x) => x.path === co.path) : all;
  const linked = list.filter((x) => x.from.length);
  const orphans = list.filter((x) => !x.from.length).sort((a, b) => coRank(a.path) - coRank(b.path));
  let html = `<a class="back" href="#/docs">素材</a>
    <header class="page-head"><h1 class="page-title">正典と派生</h1><p class="page-sub">左が正典のノード、右が各社のESです。ESから、使っているノードすべてに線がつながります。</p>
      <p class="cg-legend"><span class="cg-key is-main">中心にしたノード</span><span class="cg-key">ほかに使ったノード</span><span class="cg-key is-draft">下書き</span><a class="act" href="${docLink(CANON_PATH)}">${ICONS.doc}正典のファイル</a></p></header>`;
  if (!nodes.length || !all.length) return html + `<p class="hint">${loadingNote() || (nodes.length ? "各社のESがまだありません。" : "正典がまだありません。")}</p>`;
  const chip = (slug, label, n) => `<a href="${canonLink("", slug && `co=${encodeURIComponent(slug)}`)}"${slug === (co?.slug || "") ? ' aria-current="true"' : ""}>${esc(label)}<span>${n}</span></a>`;
  html += `<nav class="filter co-filter" aria-label="企業で絞り込む">${ICONS.filter}${chip("", "すべて", all.length)}${companies.map((c) => chip(c.slug, docName(c.path), c.n)).join("")}</nav>`;
  if (linked.length) html += graph(nodes, linked, !!co);
  if (orphans.length) {
    html += `<details class="note-missing cg-orphans"><summary>まだ正典につないでいないES<span class="count">${orphans.length}</span></summary>
      <p class="hint">ノートで設問の情報の行に「元: K1-A」と書くと、上のグラフに並びます。</p><ul class="cg-kids">${orphans.map((x) => kidItem(x)).join("")}</ul></details>`;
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

// ノードのページ: 事実の項目。使ったESは項目ごとに開く
function viewCanonNode(id) {
  const nodes = canonNodes();
  const n = nodes.find((x) => x.id === id);
  if (!n) return `<a class="back" href="${canonLink()}">正典と派生</a><p class="hint">${nodes.length || !state.docs ? "このノードは見つかりません。" : "読み込み中…"}</p>`;
  const kids = derivedOf(id);
  const i = nodes.indexOf(n);
  const step = (m, label) => (m ? `<a class="btn small" href="${canonLink(m.id)}" aria-label="${label}: ${esc(m.name)}">${label === "前のノード" ? "‹" : ""} ${esc(m.id)} ${label === "次のノード" ? "›" : ""}</a>` : "");
  return `<a class="back" href="${canonLink()}">正典と派生</a>
    <header class="page-head"><p class="canon-head-id"><b class="canon-id">${esc(n.id)}</b><span class="canon-group">${esc(n.group)}</span><span class="canon-step">${step(nodes[i - 1], "前のノード")}${step(nodes[i + 1], "次のノード")}</span></p><h1 class="page-title">${esc(n.name)}</h1>
      ${n.desc ? `<div class="page-sub md">${renderMarkdown(n.desc, { dir: "profile" })}</div>` : ""}
    </header>
    <div class="theme-main"><h2 class="sec">事実<span class="count">${n.facts.length}</span>${n.unknown ? `<small class="fact-ask">未確認 ${n.unknown}件</small>` : ""}</h2>
      ${n.facts.map((f) => factCard(f, kids)).join("")}</div>`;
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
