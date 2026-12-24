// 描画とルーティング

import { CANON_PATH, COMPANY_TABS } from "./config.js";
import { getDoc, loadAllDocs } from "./data.js";
import { explain } from "./github.js";
import { esc } from "./md.js";
import { sideCompanies } from "./parts.js";
import { cfg, state, store, ui } from "./store.js";
import { companyPool, companyRows, currentTab, searching, viewCompanies } from "./views/companies.js";
import { viewCompany } from "./views/company.js";
import { viewCanon, viewDoc, viewDocs } from "./views/docs.js";
import { viewAddEvent, viewEdit } from "./views/edit.js";
import { viewHome } from "./views/home.js";
import { loadSearchDocs, searchResults, viewSearch } from "./views/search.js";
import { viewLogin, viewSettings } from "./views/settings.js";

export const $view = () => document.getElementById("view");

// 画面のフォームに、まだ保存していない書きかけがあるか（入力すると data-dirty が付く）
export const isDirty = () => !!document.querySelector("#view form[data-dirty]");

// CSP（style-src に 'unsafe-inline' がない）で HTML の style 属性は効かないので、
// 位置や幅は data-css に書き、描いたあとに CSSOM で当てる（スクリプトからの指定は CSP で止まらない）
export function applyCss(root) {
  root.querySelectorAll("[data-css]").forEach((el) => (el.style.cssText = el.dataset.css));
}

// 読んでいた場所。描き直しても、戻る・進むで戻っても、ブラウザがタブを読み直しても、同じ所から読めるようにする。
// 履歴の1つ1つ（history.state）に残すので、リンクから新しく開いたときは一番上から始まる
history.scrollRestoration = "manual";
let factTo = null; // これから移る正典の事実（素材を読み終えて、その項目が描けたら移る）
let drawn = null; // 描き終えた画面の URL（描いている途中は null）
const readable = () => ["doc", "docs"].includes(route().parts[0]);
const placeNow = () => ({
  y: window.scrollY,
  // 開いていた設問など。素材の画面だけ（ほかの画面は、並びが変わると別の欄が開いてしまう）
  open: readable() ? [...$view().querySelectorAll("details")].map((d) => d.open) : null,
});

function restorePlace(place) {
  if (place.open) {
    const all = [...$view().querySelectorAll("details")];
    if (all.length === place.open.length) all.forEach((d, i) => (d.open = place.open[i]));
    const cards = [...document.querySelectorAll("details.es-card")];
    const button = document.querySelector("[data-esall]");
    if (button && cards.every((d) => d.open)) button.textContent = "すべて閉じる";
  }
  window.scrollTo(0, place.y);
}

export function savePlace() {
  if (drawn === location.hash) history.replaceState({ ...history.state, place: placeNow() }, "");
}
let saveTimer = 0;
const savePlaceSoon = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(savePlace, 150);
};
window.addEventListener("scroll", savePlaceSoon, { passive: true });
document.addEventListener("toggle", savePlaceSoon, true);

export function route() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  return { parts: (path || "home").split("/").map(decodeURIComponent), query: new URLSearchParams(query) };
}

export function renderChrome() {
  const [name, arg, sub] = route().parts;
  const tab = { c: "companies", new: "companies", doc: "docs", add: "home", calendar: "home", schedule: "home" }[name] || name;
  document.querySelectorAll(".tabs a").forEach((a) => a.toggleAttribute("aria-current", a.dataset.tab === tab));
  document.querySelectorAll(".top-acts a").forEach((a) => a.toggleAttribute("aria-current", a.getAttribute("href") === `#/${name}`));
  // 左の「選考中の企業」。変わったときだけ描き直す（中のスクロールの位置を保つ）
  const side = document.getElementById("side-cos");
  const html = cfg.token && state.loaded ? sideCompanies(name === "c" ? arg : "") : "";
  if (side.dataset.html !== html) { side.innerHTML = html; side.dataset.html = html; }
  // 画面ごとに幅を変える（フォームや文章は読みやすい幅、一覧やダッシュボードは広く）
  $view().dataset.view = sub === "edit" && name !== "docs" ? "form" : { new: "form", add: "form", settings: "form", search: "form" }[name] || name || "home";
  document.getElementById("reload").classList.toggle("spinning", state.loading);
  document.body.classList.toggle("signed-out", !cfg.token);
}

export async function render() {
  // ログインの画面は企業の一覧にまとめた
  if (route().parts[0] === "logins") return void location.replace("#/companies");
  renderChrome();
  const view = $view();
  if (!cfg.token) {
    view.innerHTML = viewLogin();
    return;
  }
  if (!state.loaded) {
    view.innerHTML = state.error
      ? `<div class="error-panel"><p class="error">${esc(state.error)}</p><button class="btn primary wide" data-retry>もう一度読み込む</button></div>`
      : `<div class="skeleton" aria-label="読み込み中"><i></i><i></i><i></i><i></i></div>`;
    return;
  }
  const { parts, query } = route();
  const [name, arg, sub] = parts;
  const hash = location.hash;
  const again = drawn === hash; // 同じ画面の描き直し
  const back = again ? null : history.state?.place; // 前に開いていた画面に戻ってきた
  if (!again) drawn = null;
  // 「#/docs/canon/K1-A」は、ノードのページのその事実
  const fact = name === "docs" && arg === "canon" && sub?.includes("-") ? sub : null;
  if (!again) factTo = back ? null : fact;
  let html;
  try {
    // 以前の予定のタブ（#/calendar/<日>）は、その日を選んだホームに
    if (name === "calendar") return void location.replace(`#/home${arg ? `?d=${encodeURIComponent(arg)}` : ""}`);
    if (name === "companies") html = viewCompanies();
    else if (name === "c" && arg && sub === "edit") html = viewEdit(arg);
    else if (name === "c" && arg) html = viewCompany(arg, sub);
    else if (name === "new") html = viewEdit(null);
    else if (name === "add") html = viewAddEvent(arg, query.get("c"), query.get("p"));
    // 以前の「#/docs/<設問の種類>」は、その種類で絞った正典に。「#/docs/final/…」（確定版）は素材に
    else if (name === "docs") html = arg === "canon" ? viewCanon(sub, query) : viewDocs(arg && arg !== "final" ? new URLSearchParams({ kind: arg }) : query);
    else if (name === "search") html = viewSearch();
    else if (name === "settings") html = viewSettings();
    else if (name === "doc") {
      if (!state.docCache.has(arg)) view.innerHTML = `<p class="hint loading">読み込み中…</p>`;
      const doc = await getDoc(arg);
      if (route().parts[1] !== arg) return; // 読み込み中に別の画面へ移動した
      html = viewDoc(arg, doc);
    } else html = viewHome(query);
  } catch (e) {
    html = `<p class="error">${esc(e.status ? explain(e) : `表示できませんでした（${e.message}）`)}</p>`;
  }
  if (state.error) {
    html = (state.offline
      ? `<p class="offline">電波がないため、前回読み込んだ内容を表示しています。変更は保存できません。</p>`
      : `<p class="error">${esc(state.error)}</p>`) + html;
  }
  const place = again ? placeNow() : back;
  view.innerHTML = html;
  applyCss(view);
  afterRender(name, sub, arg);
  if (place) restorePlace(place);
  const factEl = fact && document.getElementById(fact);
  factEl?.classList.add("is-target");
  if (factEl && factTo) {
    factEl.scrollIntoView({ block: "start" });
    factTo = null;
  }
  if (location.hash === hash) drawn = hash;
}

function afterRender(name, sub, arg) {
  // 素材の一覧は全部の素材の中身から作るので、まだ読んでいないものを読んでから描き直す
  if (name === "docs") document.querySelector(".kind-chips [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  if (name === "docs") loadAllDocs().then((loaded) => loaded && route().parts[0] === "docs" && render());
  if (name === "doc" && arg?.startsWith("notes/") && !state.docCache.has(CANON_PATH)) {
    getDoc(CANON_PATH).then(() => route().parts[1] === arg && render()).catch(() => {});
  }
  // 「?at=k」（正典のノードから各社のESへ）は、その設問を開いて移る
  const at = route().query.get("at");
  if (name === "doc" && at) {
    const el = document.querySelector(`[data-sec="${at}"]`);
    if (el?.tagName === "DETAILS") el.open = true;
    el?.scrollIntoView({ block: "start" });
    el?.classList.add("is-target");
  }
  if (name === "search") {
    const box = document.getElementById("q");
    box.addEventListener("input", () => {
      ui.q = box.value;
      document.getElementById("results").innerHTML = searchResults(ui.q);
    });
    if (!ui.q) box.focus();
    loadSearchDocs();
  }
  if (name === "companies") {
    document.getElementById("co-sort").addEventListener("change", (ev) => {
      ui.sort = ev.target.value;
      store.set("jh.sort", ui.sort);
      document.getElementById("co-results").innerHTML = companyRows();
    });
    document.getElementById("co-ind").addEventListener("change", (ev) => {
      ui.industry = ev.target.value;
      store.set("jh.industry", ui.industry);
      render();
    });
    const box = document.getElementById("cq");
    box.addEventListener("input", () => {
      ui.cq = box.value;
      document.getElementById("co-results").innerHTML = companyRows();
      const pool = companyPool();
      document.querySelectorAll(".ctabs button").forEach((b) => {
        const t = COMPANY_TABS.find((x) => x.v === b.dataset.ctab);
        b.querySelector("span").textContent = pool.filter(t.test).length;
        b.setAttribute("aria-selected", !searching() && b.dataset.ctab === currentTab());
      });
    });
  }
}
