// 正典: profile/正典.md
// ESの元になる事実の、ただ1つのデータ。「## K1. 名前」がノード（話題）で、その下の「> 種類: …」が情報の行、
// 「### K1-A. 名前」が事実の項目。項目の下の「> 」の行は、出典・注意・推測・未確認。文章の版は持たない。
// 各社のESは、ノートの情報の行の「元: K1-A・K1-E」で項目につながる

import { CANON_PATH, TOPICS } from "./config.js";
import { parseMeta } from "./md.js";
import { state } from "./store.js";

const NODE = /^## (K\d+)\.\s*(.*)$/;
const FACT = /^### (K\d+-[A-Z]+)\.\s*(.*)$/;
const NOTE = /^(出典|注意|推測|未確認)[:：]\s*(.*)$/;
const parsed = new WeakMap();

// 「元: K1-A・K3」→ ["K1-A", "K3"]（ノードだけを指す書き方も読む）
export const parseFrom = (s = "") => s.match(/K\d+(?:-[A-Z]+)?/g) || [];
export const nodeIdOf = (label) => label.split("-")[0];
export const inNode = (from, id) => from.some((k) => nodeIdOf(k) === id);

export function parseCanon(doc) {
  if (parsed.has(doc)) return parsed.get(doc);
  const list = [];
  let node = null;
  let fact = null;
  for (const line of doc.text.split("\n")) {
    const m = line.match(NODE);
    if (m) {
      node = { id: m[1], name: m[2].trim(), kinds: [], desc: [], facts: [] };
      fact = null;
      list.push(node);
      continue;
    }
    if (/^## /.test(line)) node = null;
    if (!node) continue;
    const f = line.match(FACT);
    if (f) {
      fact = { id: f[1], name: f[2].trim(), body: [], notes: [] };
      node.facts.push(fact);
      continue;
    }
    if (!line.startsWith(">")) {
      (fact ? fact.body : node.desc).push(line);
      continue;
    }
    const text = line.replace(/^>\s?/, "");
    const meta = !fact && parseMeta(text);
    if (meta) node.kinds = (meta.種類 || "").split(/[、,]/).map((s) => s.trim()).filter(Boolean);
    else if (fact) {
      const n = text.match(NOTE);
      fact.notes.push(n ? { type: n[1], text: n[2] } : { type: "", text });
    } else node.desc.push(text);
  }
  for (const n of list) {
    n.desc = n.desc.join("\n").trim();
    n.topics = TOPICS.filter((t) => n.kinds.includes(t.name)).map((t) => t.key);
    for (const f of n.facts) f.body = f.body.join("\n").trim();
    // 本人に聞きたいことの数
    n.unknown = n.facts.reduce((a, f) => a + f.notes.filter((x) => x.type === "未確認").length, 0);
  }
  parsed.set(doc, list);
  return list;
}

// 読み込んだ正典のノード。読み込んでいなければ空
export function canonNodes() {
  const doc = state.docCache.get(CANON_PATH);
  return doc ? parseCanon(doc) : [];
}
