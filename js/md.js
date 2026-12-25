// リポジトリ内の Markdown（profile/・notes/・メモ欄）を表示するための最小限のレンダラー。
// 見出しごとに区切って文字数・コピーを付けられるよう、HTML 文字列ではなくブロックの配列を返す。

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
// ESの字数: 空白・改行を除いて数える
export const countChars = (s) => s.replace(/\s/g, "").length;

function resolvePath(dir, href) {
  const parts = dir ? dir.split("/") : [];
  for (const seg of href.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function link(label, href, ctx) {
  const raw = href.replace(/&amp;/g, "&");
  if (/^https?:\/\//.test(raw)) {
    return `<a href="${href}" title="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }
  const path = raw.split("#")[0];
  if (path.endsWith(".md")) {
    const full = resolvePath(ctx.dir || "", path);
    return `<a href="#/doc/${encodeURIComponent(full)}">${label}</a>`;
  }
  return label;
}

// 裸の URL は長いので「ホスト/…/末尾」に縮める（全体は title に）
function shortUrl(url) {
  const [, host, path = ""] = url.match(/^https?:\/\/(?:www\.)?([^/?#]+)([^?#]*)/) || [, url];
  const last = path.split("/").filter((x) => x && !/^index\./.test(x)).pop() || "";
  return last ? `${host}/${path.split("/").filter(Boolean).length > 1 ? "…/" : ""}${last.length > 24 ? `${last.slice(0, 23)}…` : last}` : host;
}

export function inline(text, ctx = {}) {
  const tokens = [];
  const hold = (html) => `\u0000${tokens.push(html) - 1}\u0000`;
  let s = esc(text);
  s = s.replace(/`([^`]+)`/g, (_, code) => hold(`<code>${code}</code>`));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => hold(link(label, href, ctx)));
  // 「(https://…)」の閉じ括弧や文末の句読点は URL に含めない（URL の中で開いた括弧の閉じは残す）
  s = s.replace(/https?:\/\/[^\s<>（）「」、。]+/g, (url) => {
    let [, body, tail = ""] = url.match(/^(.*?)([.,;:!?)]+)?$/);
    while (tail.startsWith(")") && (body.match(/\(/g) || []).length > (body.match(/\)/g) || []).length) {
      body += ")";
      tail = tail.slice(1);
    }
    return hold(link(shortUrl(body), body, ctx)) + tail;
  });
  // 正典の事実のラベル（K1-A）は、その項目へのリンクにする。素材のファイルの中では、ノードだけの番号（K1）も
  s = s.replace(ctx.dir ? /(?<![\w-])K\d+(?:-[A-Z]+)?(?![\w-])/g : /(?<![\w-])K\d+-[A-Z]+(?![\w-])/g, (k) => hold(canonRef(k)));
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[i]);
}

// コピー用のプレーンテキスト（Markdown 記法を外す）
export function plain(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1");
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));
}

// ESの文章の情報の行: 「> 種類: ガクチカ｜字数: 200字以内｜状態: 提出 2026-10-30｜ルート: 早期選考｜元: K1-A」（「話: E1」は以前の番号）。
// 「> 分類: 経験」は正典のノードの置き場所
const META_KEYS = ["分類", "種類", "字数", "状態", "ルート", "話", "元"];
// 「元: K1-A・K2-C」は正典の事実へのリンクにする
const canonRef = (k) => `<a href="#/docs/canon/${k}">${k}</a>`;
const metaFrom = (v) => esc(v).replace(/K\d+(?:-[A-Z]+)?/g, canonRef);

export function parseMeta(line) {
  const pairs = line.split("｜").map((x) => x.match(/^\s*([^:：]+)[:：]\s*(.*?)\s*$/));
  if (!pairs.every((m) => m && META_KEYS.includes(m[1]))) return null;
  return Object.fromEntries(pairs.map((m) => [m[1], m[2]]));
}

const LIST_RE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

function renderList(items, ctx) {
  let html = "";
  const stack = [];
  for (const it of items) {
    const tag = /\d/.test(it.marker) ? "ol" : "ul";
    const top = stack[stack.length - 1];
    if (!top || it.indent > top.indent) {
      stack.push({ indent: it.indent, tag });
      html += `<${tag}>`;
    } else {
      while (stack.length > 1 && it.indent < stack[stack.length - 1].indent) {
        html += `</li></${stack.pop().tag}>`;
      }
      html += "</li>";
    }
    let body = it.text;
    let cls = "";
    const task = body.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      cls = ` class="task${task[1] === " " ? "" : " checked"}"`;
      body = task[2];
    }
    html += `<li${cls}>${inline(body, ctx)}${it.more.map((m) => "<br>" + inline(m, ctx)).join("")}`;
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

export function parseMarkdown(text, ctx = {}) {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trim().startsWith("```")) {
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      i++;
      const t = body.join("\n");
      blocks.push({ type: "code", text: t, html: `<pre><code>${esc(t)}</code></pre>` });
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      blocks.push({ type: "h", level, text: h[2], html: `<h${level + 1}>${inline(h[2], ctx)}</h${level + 1}>` });
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push({ type: "hr", text: "", html: "<hr>" });
      i++;
      continue;
    }
    if (line.trim().startsWith("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || "")) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]));
      const th = head.map((c) => `<th>${inline(c, ctx)}</th>`).join("");
      const tb = rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, ctx)}</td>`).join("")}</tr>`).join("");
      blocks.push({ type: "table", text: "", html: `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>` });
      continue;
    }
    if (line.trimStart().startsWith(">")) {
      const body = [];
      while (i < lines.length && lines[i].trimStart().startsWith(">")) body.push(lines[i++].trimStart().replace(/^>\s?/, ""));
      const meta = body.length === 1 && parseMeta(body[0]);
      if (meta) {
        blocks.push({ type: "meta", meta, text: "", html: `<p class="meta">${Object.entries(meta).map(([k, v]) => `<span><i>${esc(k)}</i>${k === "元" ? metaFrom(v) : esc(v)}</span>`).join("")}</p>` });
        continue;
      }
      blocks.push({ type: "quote", text: body.join("\n"), html: `<blockquote>${body.map((b) => inline(b, ctx)).join("<br>")}</blockquote>` });
      continue;
    }
    if (LIST_RE.test(line)) {
      const items = [];
      while (i < lines.length && lines[i].trim()) {
        const m = lines[i].match(LIST_RE);
        if (m) items.push({ indent: m[1].replace(/\t/g, "    ").length, marker: m[2], text: m[3], more: [] });
        else if (/^\s/.test(lines[i]) && items.length) items[items.length - 1].more.push(lines[i].trim());
        else break;
        i++;
      }
      blocks.push({ type: "list", text: items.map((it) => it.text).join("\n"), html: renderList(items, ctx) });
      continue;
    }
    const body = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6})\s/.test(lines[i]) &&
      !LIST_RE.test(lines[i]) &&
      !lines[i].trimStart().startsWith(">") &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith("|")
    ) {
      body.push(lines[i++]);
    }
    if (!body.length) {
      // どの記法にも当てはまらない行（表の崩れなど）は段落として出す
      body.push(lines[i++]);
    }
    blocks.push({ type: "p", text: body.join("\n"), html: `<p>${body.map((b) => inline(b, ctx)).join("<br>")}</p>` });
  }
  return blocks;
}

export function renderMarkdown(text, ctx) {
  return parseMarkdown(text, ctx)
    .map((b) => b.html)
    .join("");
}
