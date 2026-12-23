// 状況を変えるシート。操作はここに1つにまとめ、画面には「状況」のボタンを1つだけ置く。
// data-sheet="p:<slug>:<ルートのid>" で選考ルート、"e:<slug>:<予定の番号>" で予定を開く。
// 中のボタンは画面のボタンと同じ data-*（data-pass・data-wait・data-state・data-done・data-modal）で動く

import { STATE_GROUPS, STATES } from "../config.js";
import { evWhen } from "../dates.js";
import { esc } from "../md.js";
import { bySlug, flowIndex, isResult, isWaiting, programOf, routeOfEvent, stepOf } from "../model.js";
import { statePill } from "../parts.js";
import { route } from "../render.js";

const act = (attr, label, hint = "", primary = false) =>
  `<button type="button" class="sheet-act${primary ? " primary" : ""}" ${attr}><b>${esc(label)}</b>${hint ? `<span>${esc(hint)}</span>` : ""}</button>`;

// いまの段階でできること（ルートの状況から）。結果の連絡からは「受けた」を出さない
function routeActs(c, p, { result = false } = {}) {
  const key = `${esc(c.slug)}:${esc(p.id)}`;
  const idx = flowIndex(p);
  if (p.state === "plan") {
    return [
      act(`data-pass="${key}"`, "応募した", p.flow[0] ? `${p.flow[0]}から選考が始まる` : "選考中にする", true),
      act(`data-state="${key}:skip"`, "応募しない（見送り）", "このルートの予定はホームに出なくなる"),
    ];
  }
  if (p.state !== "todo" || !p.flow.length) return [];
  if (idx < 0) return [act(`data-pass="${key}"`, "選考を始める", `${p.flow[0]}から`, true)];
  const step = p.flow[idx];
  const next = p.flow[idx + 1];
  return [
    !result && !isWaiting(c, p) ? act(`data-wait="${key}"`, `${step}を受けた・結果待ち`, "結果の連絡を待つ。段階はそのまま", true) : "",
    act(`data-pass="${key}"`, `${step}を通過`, next ? `次は${next}` : "内定", result || isWaiting(c, p)),
    act(`data-state="${key}:rejected"`, "不合格", `${step}で終わった`),
  ];
}

function routeSheet(c, p) {
  const slug = esc(c.slug);
  const pid = esc(p.id);
  const now = [p.state === "todo" && p.step ? esc(p.step) : "", isWaiting(c, p) ? '<span class="tag wait">結果待ち</span>' : ""].filter(Boolean).join(" ");
  const acts = routeActs(c, p).join("");
  return `
    <form method="dialog" class="sheet-inner">
      <p class="sheet-title">${esc(c.name)}<small>${esc(p.title || p.kind)}</small></p>
      <p class="sheet-now">いま ${statePill(p.state)} ${now}</p>
      ${acts ? `<div class="sheet-acts">${acts}</div>` : ""}
      <p class="sheet-group">状況を選ぶ</p>
      ${STATE_GROUPS.map((g) => `
        <div class="sheet-options">
          ${g.states.map((st) => `<button type="button" class="sheet-opt${st === p.state ? " current" : ""}" data-state="${slug}:${pid}:${st}">
            ${statePill(st)}<span>${esc(STATES[st].hint)}</span>${st === p.state ? "<em>いま</em>" : ""}</button>`).join("")}
        </div>`).join("")}
      <button class="btn wide" value="cancel" data-close-sheet>閉じる</button>
    </form>`;
}

function eventSheet(c, i) {
  const e = { ...c.events[i], i };
  if (!c.events[i]) return "";
  const key = `${esc(c.slug)}:${i}`;
  const p = routeOfEvent(c, e);
  const idx = p ? flowIndex(p) : -1;
  const si = stepOf(c, e);
  // その予定がいまの段階のもの（応募前なら最初の段階のもの）なら、ルートの状況も変えられる
  let acts = [];
  if (!e.done && p?.flow.length) {
    if (isResult(e)) acts = p.state === "todo" && idx >= 0 ? routeActs(c, p, { result: true }) : [];
    else if (p.state === "todo" && idx >= 0 && si === idx) acts = routeActs(c, p);
    else if (p.state === "plan" && si === 0) acts = routeActs(c, p);
  }
  const plain = acts.length ? "段階・状況はそのまま" : "";
  const onCompany = route().parts[0] === "c" && route().parts[1] === c.slug;
  const w = evWhen(e).main;
  return `
    <form method="dialog" class="sheet-inner">
      <p class="sheet-title">${esc(c.name)}<small>${esc(e.title)}${w ? `（${esc(w)}）` : ""}</small></p>
      <div class="sheet-acts">
        ${acts.join("")}
        ${e.done
          ? act(`data-undone="${key}"`, "未完了に戻す", "", true)
          : act(`data-done="${key}"`, isResult(e) ? "連絡が来た（済みにする）" : "済みにする", plain, !acts.length)}
        ${act(`data-modal="ev:${key}"`, e.date ? "予定を編集" : "日付を入れる・編集", e.date ? "日付・内容を直す、削除する" : "日付が決まったら入れる")}
        ${onCompany ? "" : `<a class="sheet-act" href="#/c/${esc(c.slug)}${p ? `/${esc(p.id)}` : ""}"><b>企業のページを開く</b></a>`}
      </div>
      <button class="btn wide" value="cancel" data-close-sheet>閉じる</button>
    </form>`;
}

export function openSheet(spec) {
  const [kind, slug, arg] = spec.split(":");
  const c = bySlug(slug);
  if (!c) return;
  const html = kind === "e" ? eventSheet(c, Number(arg)) : programOf(c, arg) ? routeSheet(c, programOf(c, arg)) : "";
  if (!html) return;
  let dlg = document.getElementById("status-sheet");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "status-sheet";
    dlg.className = "sheet-dialog";
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg || ev.target.closest("[data-close-sheet], a[href]")) dlg.close();
    });
    document.body.append(dlg);
  }
  dlg.innerHTML = html;
  dlg.showModal();
}
