// 正典: profile/正典.md
// ESの文章と事実の、ただ1つの共通資料。「## K1. 名前」がノードで、その下の「> 種類: …」が情報の行、
// 「### 本文」「### 400字」などが版。ノードの終わりの「### 事実」「### 深掘り」「### まだ分からないこと」は版ではなく事実の元帳。
// 版のメモ（版の下の「> 」の行）が「本人・」で始まるものは、本人が書いて出したそのままの文。
// 各社のESは、ノートの情報の行の「元: K1」でノードにつながる

import { CANON_PATH, TOPICS } from "./config.js";
import { countChars, parseMeta } from "./md.js";
import { state } from "./store.js";

const NODE = /^## (K\d+)\.\s*(.*)$/;
const FACT = /^(事実|深掘り|まだ分からない)/;
const parsed = new WeakMap();

// 「元: K1・K3」→ ["K1", "K3"]
export const parseFrom = (s = "") => s.match(/K\d+/g) || [];
// 見出しの「400字」「（1つ50字）」→ 400。字数の目盛りの上限に使う
export const limitOf = (head = "") => Number(head.match(/(\d+)字/)?.[1]) || 0;
// 「まだ分からないこと」の項目の数（番号付き・箇条書き）
const countItems = (body) => body.split("\n").filter((l) => /^\s*(\d+\.|[-*])\s+(?!~~)/.test(l)).length;

export function parseCanon(doc) {
  if (parsed.has(doc)) return parsed.get(doc);
  const lines = doc.text.split("\n");
  const nodes = [];
  let node = null;
  let ver = null;
  let code = false;
  lines.forEach((line, i) => {
    const fence = line.trim().startsWith("```");
    const m = !code && line.match(NODE);
    if (fence) code = !code;
    if (m) {
      node = { id: m[1], name: m[2].trim(), meta: {}, desc: [], secs: [], line: i };
      ver = null;
      nodes.push(node);
      return;
    }
    if (!node) return;
    if (!code && !fence && /^## /.test(line)) {
      node = null;
      return;
    }
    if (!code && !fence && /^### /.test(line)) {
      ver = { head: line.replace(/^###\s*/, "").trim(), body: [], memo: [], line: i };
      node.secs.push(ver);
      return;
    }
    if (!code && !fence && line.startsWith(">")) {
      const text = line.replace(/^>\s?/, "");
      const meta = !ver && !Object.keys(node.meta).length && parseMeta(text);
      if (meta) node.meta = meta;
      else (ver ? ver.memo : node.desc).push(text);
    } else (ver ? ver.body : node.desc).push(line);
  });
  const list = nodes.map((n) => {
    const kinds = (n.meta.種類 || "").split(/[、,]/).map((s) => s.trim()).filter(Boolean);
    const secs = n.secs.map((v) => {
      const body = v.body.join("\n").replace(/\n{3,}/g, "\n\n").trim();
      const memo = v.memo.join("\n").trim();
      return {
        head: v.head,
        body,
        memo,
        // ESの欄に貼るときは、段落の間の空行を1つの改行にする
        text: body.replace(/\n\s*\n/g, "\n"),
        chars: countChars(body),
        limit: limitOf(v.head),
        mine: /^本人/.test(memo),
        line: v.line,
        fact: FACT.test(v.head),
      };
    });
    const versions = secs.filter((v) => !v.fact && v.body);
    const facts = secs.filter((v) => v.fact && v.body);
    return {
      id: n.id,
      name: n.name,
      desc: n.desc.join("\n").trim(),
      kinds,
      topics: TOPICS.filter((t) => kinds.includes(t.name)).map((t) => t.key),
      versions,
      facts,
      // まだ分からない事実の数
      unknown: facts.filter((f) => f.head.startsWith("まだ分からない")).reduce((a, f) => a + countItems(f.body), 0),
      // 版が未完成（【】が残っている）か。本人の文の【良かった点】のような見出しは数えない
      open: versions.some((v) => !v.mine && /【[^】]*】/.test(v.body)),
      line: n.line,
    };
  });
  parsed.set(doc, list);
  return list;
}

// 読み込んだ正典のノード。読み込んでいなければ空
export function canonNodes() {
  const doc = state.docCache.get(CANON_PATH);
  return doc ? parseCanon(doc) : [];
}

// ---------- 版を書く・直す・消す ----------
// 別の端末と競合したら最新に当て直すので、ノードと見出しで場所を探し、何度当てても同じ結果になるようにする

function nodeRange(lines, id) {
  const start = lines.findIndex((l) => l.startsWith(`## ${id}.`));
  if (start < 0) throw new Error(`正典に ${id} が見つかりません。別の端末で変わったかもしれないので、最新の内容を読み込んでから直してください。`);
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return { start, end };
}

function secRange(lines, start, end, head) {
  const from = lines.findIndex((l, i) => i > start && i < end && l.replace(/^###\s*/, "").trim() === head && l.startsWith("### "));
  if (from < 0) return null;
  let to = lines.findIndex((l, i) => i > from && i < end && l.startsWith("### "));
  if (to < 0) to = end;
  return { from, to };
}

const block = (v) => [`### ${v.head}`, "", ...v.body.trim().split("\n"), ...(v.memo ? ["", ...v.memo.split("\n").map((l) => `> ${l}`)] : []), ""];

// old の見出しの版を v に書き換える。old がなければ、同じ見出しの版を書き換えるか、事実の前（なければノードの末尾）に足す
export function setCanonVersion(text, id, old, v) {
  const lines = text.split("\n");
  const { start, end } = nodeRange(lines, id);
  const at = (old && secRange(lines, start, end, old)) || secRange(lines, start, end, v.head);
  if (at) {
    lines.splice(at.from, at.to - at.from, ...block(v));
  } else {
    let pos = lines.findIndex((l, i) => i > start && i < end && l.startsWith("### ") && FACT.test(l.slice(4)));
    if (pos < 0) {
      pos = end;
      while (pos > start + 1 && lines[pos - 1] === "") pos--;
      lines.splice(pos, 0, "", ...block(v).slice(0, -1));
    } else lines.splice(pos, 0, ...block(v));
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function removeCanonVersion(text, id, head) {
  const lines = text.split("\n");
  const { start, end } = nodeRange(lines, id);
  const at = secRange(lines, start, end, head);
  if (!at) return text;
  lines.splice(at.from, at.to - at.from);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}
