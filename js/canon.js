// 正典: profile/正典.md
// ESの文章と事実の、ただ1つの共通資料。「## K1. 名前」がノードで、その下の「> 種類: …」が情報の行、
// 「### 本文」「### 400字」などが版。ノードの終わりの「### 事実」「### 深掘り」「### まだ分からないこと」は版ではなく事実の元帳。
// 版のメモ（版の下の「> 」の行）に「提出」とあるものは、その会社に出したそのままの文。
// 各社のESは、ノートの情報の行の「元: K1」でノードにつながる

import { CANON_PATH, TOPICS } from "./config.js";
import { countChars, parseMeta } from "./md.js";
import { state } from "./store.js";

const NODE = /^## (K\d+)\.\s*(.*)$/;
const FACT = /^(事実|深掘り|まだ分からない)/;
const parsed = new WeakMap();

// 「元: K1・K3」→ ["K1", "K3"]
export const parseFrom = (s = "") => s.match(/K\d+/g) || [];
// 見出しの「400字」「（1つ50字）」→ 400。版の字数と比べる上限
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
      // 版が未完成（【】が残っている）か。出した文の【良かった点】のような見出しは数えない
      open: versions.some((v) => !v.memo.includes("提出") && /【[^】]*】/.test(v.body)),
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
