// 正典: profile/正典.md
// ESの文章の元になる、ただ1つの共通資料。「## K1. 名前」がノードで、その下の「> 話: E1｜種類: …」が情報の行、
// 「### 本文」「### 400字」などが版。各社のESは、ノートの情報の行の「元: K1」でノードにつながる

import { CANON_PATH, TOPICS } from "./config.js";
import { countChars } from "./finals.js";
import { parseMeta } from "./md.js";
import { state } from "./store.js";

const NODE = /^## (K\d+)\.\s*(.*)$/;
const parsed = new WeakMap();

// 「元: K1・K3」→ ["K1", "K3"]
export const parseFrom = (s = "") => (s.match(/K\d+/g) || []);

export function parseCanon(doc) {
  if (parsed.has(doc)) return parsed.get(doc);
  const lines = doc.text.split("\n");
  const nodes = [];
  let node = null;
  let ver = null;
  let code = false;
  lines.forEach((line, i) => {
    if (line.trim().startsWith("```")) code = !code;
    const m = !code && line.match(NODE);
    if (m) {
      node = { id: m[1], name: m[2].trim(), meta: {}, desc: [], versions: [], line: i };
      ver = null;
      nodes.push(node);
      return;
    }
    if (!node) return;
    if (!code && /^## /.test(line)) {
      node = null;
      return;
    }
    if (!code && /^### /.test(line)) {
      ver = { head: line.replace(/^###\s*/, "").trim(), body: [], memo: [], line: i };
      node.versions.push(ver);
      return;
    }
    if (line.startsWith(">")) {
      const text = line.replace(/^>\s?/, "");
      const meta = !ver && !Object.keys(node.meta).length && parseMeta(text);
      if (meta) node.meta = meta;
      else (ver ? ver.memo : node.desc).push(text);
    } else (ver ? ver.body : node.desc).push(line);
  });
  const list = nodes.map((n) => {
    const kinds = (n.meta.種類 || "").split(/[、,]/).map((s) => s.trim()).filter(Boolean);
    const versions = n.versions
      .map((v) => {
        const body = v.body.join("\n").replace(/\n{3,}/g, "\n\n").trim();
        return { head: v.head, body, memo: v.memo.join("\n").trim(), text: body.replace(/\n\s*\n/g, "\n"), chars: countChars(body), line: v.line };
      })
      .filter((v) => v.body);
    return {
      id: n.id,
      name: n.name,
      desc: n.desc.join("\n").trim(),
      eps: (n.meta.話 || "").split(/[・、,\s]+/).filter(Boolean),
      kinds,
      topics: TOPICS.filter((t) => kinds.includes(t.name)).map((t) => t.key),
      versions,
      // 本文が未完成（【】が残っている）か
      open: versions.some((v) => /【[^】]*】/.test(v.body)),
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

export const hasCanon = () => !!state.docs?.find((g) => g.dir === "profile")?.paths.includes(CANON_PATH);
