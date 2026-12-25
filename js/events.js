// 画面の操作を受け取る

import { addRecord, dropCompany, markAllDone, markDone, markWaiting, saveMypage, setResultDate, statusClick, undoable } from "./actions.js";
import { DEFAULT_FLOW, PRIORITY_LABEL } from "./config.js";
import { commit, DOC_KEY, idle, loadCompanies, loadDocList, newId, normalize } from "./data.js";
import { addDays, isoOf, isoToday, today } from "./dates.js";
import { esc } from "./md.js";
import { bySlug, onHome, programOf } from "./model.js";
import { $view, isDirty, render, renderChrome } from "./render.js";
import { cfg, state, store, ui } from "./store.js";
import { copy, takeToastAction, toast } from "./toast.js";
import { homeHref } from "./views/agenda.js";
import { openSheet } from "./views/sheet.js";
import { closeModal, deleteFromModal, openModal, submitModal } from "./views/modals.js";
import { eventFieldset, programFieldset, readEvent, readForm } from "./views/edit.js";
import { viewLogin } from "./views/settings.js";

document.addEventListener("click", async (ev) => {
  const t = ev.target.closest("button, [data-copy]");
  if (!t) return;
  if (t.hasAttribute("data-toast-action")) {
    const action = takeToastAction();
    if (action) await action.run();
    return;
  }
  if (t.hasAttribute("data-retry")) {
    state.error = null;
    await Promise.all([loadCompanies(), loadDocList().catch(() => {})]);
    return render();
  }
  if (t.dataset.jump) {
    document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (t.dataset.copy !== undefined) return copy(t.dataset.copy, t.dataset.copyLabel);
  // 状況のシートの中で選んだら、シートを閉じてから（モーダルを開くものも）
  if (t.closest("#status-sheet")) document.getElementById("status-sheet").close();
  if (t.dataset.done) return markDone(t.dataset.done);
  if (t.dataset.undone) return markDone(t.dataset.undone, false);
  if (t.dataset.doneAll) return markAllDone(t.dataset.doneAll.split(","));
  if (t.dataset.state || t.dataset.step || t.dataset.pass) return statusClick(t);
  if (t.dataset.wait) return markWaiting(...t.dataset.wait.split(":"));
  if (t.dataset.resultIn) {
    const [slug, pid, days] = t.dataset.resultIn.split(":");
    t.disabled = true;
    closeModal();
    return setResultDate(slug, pid, isoOf(addDays(today(), Number(days))));
  }
  if (t.dataset.sheet) return openSheet(t.dataset.sheet);
  if (t.dataset.modal) return openModal(t.dataset.modal);
  // 企業の見送りをやめる（見送りにするのは基本情報の編集から）
  if (t.dataset.drop) {
    const [slug, mode] = t.dataset.drop.split(":");
    t.disabled = true;
    return dropCompany(slug, mode === "on");
  }
  // 志望の企業で選考がないとき: 次の募集を確かめた日を残す
  if (t.dataset.checked) {
    const slug = t.dataset.checked;
    const c = bySlug(slug);
    const day = isoToday();
    const old = c.checked;
    t.disabled = true;
    const ok = await commit(() => { const x = bySlug(slug); if (x) x.checked = day; }, `${c.name}: 募集を確認した`, { quiet: true });
    render();
    if (ok) undoable("確認した日を記録しました", async () => { await commit(() => { const x = bySlug(slug); if (!x) return; if (old) x.checked = old; else delete x.checked; }, `${c.name}: 確認の取り消し`); render(); }, ok);
    return;
  }
  if (t.dataset.delProg || t.dataset.delEv) return deleteFromModal(t);
  if (t.dataset.ctab) {
    ui.ctab = t.dataset.ctab;
    ui.cq = "";
    store.set("jh.ctab", ui.ctab);
    return render();
  }
  if (t.dataset.prio) {
    const [slug, n] = t.dataset.prio.split(":");
    const c = bySlug(slug);
    const v = c.priority === Number(n) ? 0 : Number(n);
    const old = c.priority || 0;
    const ok = await commit(() => { const x = bySlug(slug); if (x) x.priority = v; }, `${c.name}: 志望度を${PRIORITY_LABEL[v] || "未設定"}に`, { quiet: true });
    if (ok) undoable(`志望度を「${PRIORITY_LABEL[v] || "未設定"}」にしました`, () => commit(() => { const x = bySlug(slug); if (x) x.priority = old; }, `${c.name}: 志望度を戻す`), ok);
    return;
  }
  if (t.matches("[data-add-ev], [data-add-prog], [data-remove-fs]")) t.closest("form")?.setAttribute("data-dirty", "");
  if (t.hasAttribute("data-add-ev")) {
    // 選考ルートはフォームにいま並んでいるもの（追加したばかりで未保存のルートも選べるように）
    const programs = [...t.closest("form").querySelectorAll("fieldset.pf")].map((fs) => ({
      id: fs.dataset.pid,
      kind: fs.querySelector('[name="kind"]').value,
      title: fs.querySelector('[name="title"]').value.trim(),
    }));
    document.getElementById("events").insertAdjacentHTML("beforeend", eventFieldset({}, programs));
    document.querySelector("#events fieldset:last-child .ev-title-in").focus();
    return;
  }
  if (t.hasAttribute("data-add-prog")) {
    document.getElementById("programs").insertAdjacentHTML("beforeend", programFieldset({ id: newId(), kind: "インターン", title: "", flow: DEFAULT_FLOW }));
    return;
  }
  if (t.hasAttribute("data-remove-fs")) return t.closest("fieldset").remove();
  if (t.dataset.delete) {
    const c = bySlug(t.dataset.delete);
    if (!confirm(`${c.name} を削除します。予定・ログイン情報・メモも消えます。`)) return;
    closeModal();
    const slug = c.slug;
    if (await commit(() => { state.companies = state.companies.filter((x) => x.slug !== slug); }, `${c.name} を削除`)) {
      location.hash = "#/companies";
    }
    return;
  }
  // ESのカードをすべて開く・閉じる
  if (t.hasAttribute("data-esall")) {
    const cards = [...document.querySelectorAll("details.es-card")];
    const open = !cards.every((d) => d.open);
    cards.forEach((d) => (d.open = open));
    t.textContent = open ? "すべて閉じる" : "すべて開く";
    return;
  }
  if (t.id === "reload") {
    if (isDirty() && !confirm(LEAVE)) return;
    await idle(); // 保存の途中なら、終わってから読み直す
    state.docCache.clear();
    await Promise.all([loadCompanies(), loadDocList().catch(() => {})]);
    render();
    if (!state.error) toast("最新の内容を読み込みました");
    return;
  }
  if (t.hasAttribute("data-logout")) {
    if (!confirm("この端末からトークンとデータの控えを削除します。")) return;
    ["jh.token", "jh.cache", "jh.repo", "jh.doclist", "jh.industry", "jh.kind", "jh.ctab", "jh.sort", "jh.calAll"].forEach((k) => store.del(k));
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(DOC_KEY)).forEach((k) => store.del(k));
    } catch { /* noop */ }
    location.hash = "";
    location.reload();
  }
});

// 書きかけのまま別の画面へ移ると消えるので、確かめる
const LEAVE = "書きかけの内容は保存されていません。破棄して移動しますか？";
const markDirty = (ev) => {
  const form = ev.target.closest?.("#view form");
  if (form && !["login", "settings"].includes(form.id)) form.setAttribute("data-dirty", "");
};
document.addEventListener("input", markDirty);
document.addEventListener("change", markDirty, true);
document.addEventListener("click", (ev) => {
  const a = ev.target.closest('a[href^="#"]');
  if (!a || !isDirty() || a.getAttribute("href") === location.hash) return;
  if (!confirm(LEAVE)) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  } else {
    document.querySelectorAll("#view form[data-dirty]").forEach((f) => f.removeAttribute("data-dirty"));
  }
}, true);
window.addEventListener("beforeunload", (ev) => {
  if (isDirty()) ev.preventDefault();
});

// ホームの畳む欄の開閉を覚える（済みにして描き直しても閉じないように。toggle は泡立たないので捕捉で受ける）
document.addEventListener("toggle", (ev) => {
  if (ev.target.matches?.("#cal-card") && !matchMedia("(min-width: 1200px)").matches) ui.calOpen = ev.target.open;
}, true);

document.addEventListener("change", (ev) => {
  const t = ev.target;
  if (t.dataset.toggle) return markDone(t.dataset.toggle, t.checked);
  // 予定のフォーム: 選考ルートを変えたら、段階の選択肢をそのルートのものに
  if (t.name === "program" && t.closest("fieldset.ev")) {
    const fs = t.closest("fieldset.ev");
    const form = t.closest("form");
    const c = bySlug(form.dataset.slug || form.company?.value || "");
    const flow = programOf(c, t.value)?.flow || [];
    fs.querySelector(".ev-step")?.remove();
    if (flow.length) {
      t.closest("label").insertAdjacentHTML("afterend", `<label class="ev-step">段階（選ぶと、ルートのその段階の締切・日程になる）<select name="step"><option value="">指定なし（予定と記録に出る）</option>${flow.map((s) => `<option>${esc(s)}</option>`).join("")}</select></label>`);
    }
  }
  // 予定の追加: 企業を選んだら、その企業の選考ルートを選べるようにする
  if (t.name === "company" && t.closest("#addev")) {
    const c = bySlug(t.value);
    const sel = t.closest("form").querySelector('[name="program"]');
    sel.innerHTML = `<option value="">指定なし</option>${(c?.programs || [])
      .map((p) => `<option value="${esc(p.id)}">${esc(p.kind)}：${esc(p.title || p.kind)}</option>`)
      .join("")}`;
  }
});

// 送信中は書きかけの印を外す（保存して移動するときに確かめないように）。保存できずに同じ画面に残ったら戻す
document.addEventListener("submit", async (ev) => {
  const form = ev.target;
  // <form method="dialog"> は閉じるだけ（止めるとダイアログが閉じない）
  if (form.getAttribute("method") === "dialog") return;
  ev.preventDefault();
  const dirty = form.hasAttribute("data-dirty");
  const hash = location.hash;
  form.removeAttribute("data-dirty");
  try {
    await onSubmit(form);
  } finally {
    if (dirty && form.isConnected && location.hash === hash) form.setAttribute("data-dirty", "");
  }
});

async function onSubmit(form) {
  const button = form.querySelector('[type="submit"]');

  // 企業ページのモーダル: 送ったら閉じる
  if (form.dataset.m) return submitModal(form);
  if (form.closest("#modal")) closeModal();

  // 企業ページで直接書くもの
  if (form.dataset.mypage) {
    const fd = new FormData(form);
    const get = (k) => String(fd.get(k) ?? "").trim();
    return saveMypage(form.dataset.mypage, { url: get("url"), id: get("id"), password: get("password") });
  }
  if (form.dataset.result) {
    const [slug, pid] = form.dataset.result.split(":");
    button.disabled = true;
    return setResultDate(slug, pid, form.date.value);
  }
  if (form.dataset.record) {
    const text = form.text.value.trim();
    if (!text) return;
    button.disabled = true;
    await addRecord(form.dataset.record, text, form.date?.value || undefined);
    return;
  }

  if (form.id === "login" || form.id === "settings") {
    const fd = new FormData(form);
    const token = String(fd.get("token") || "").trim();
    const repo = String(fd.get("repo") || cfg.repo).trim();
    const prev = { token: cfg.token, repo: cfg.repo, companies: state.companies, sha: state.sha, loaded: state.loaded };
    if (token) cfg.token = token;
    cfg.repo = repo;
    button.disabled = true;
    state.error = null;
    await idle();
    await loadCompanies();
    button.disabled = false;
    if (state.error) {
      // つながらなかったら元の接続に戻す（違うリポジトリに古い内容を書き込まないように）
      Object.assign(cfg, { token: prev.token, repo: prev.repo });
      Object.assign(state, { companies: prev.companies, sha: prev.sha, loaded: prev.loaded });
      if (form.id === "login") {
        cfg.token = null;
        renderChrome();
        $view().innerHTML = viewLogin(state.error);
        state.error = null;
      } else {
        toast(state.error, true);
        state.error = null;
      }
      return;
    }
    store.set("jh.token", cfg.token);
    store.set("jh.repo", cfg.repo);
    if (repo !== prev.repo) state.docCache.clear();
    loadDocList().then(render).catch(() => {});
    location.hash = "#/home";
    render();
    return;
  }

  if (form.id === "edit") {
    const data = readForm(form);
    if (data.events.some((e) => !e.title)) return toast("予定には内容を入れてください（日付は空でもかまいません）", true);
    const slug = form.dataset.slug || data.slug;
    const isNew = !form.dataset.slug;
    if (isNew && bySlug(slug)) return toast(`識別名「${slug}」はもう使われています。別の識別名にしてください`, true);
    delete data.slug;
    button.disabled = true;
    const saved = await commit(() => {
      let c = bySlug(slug);
      if (!c) {
        c = normalize({ slug, name: data.name, programs: [], history: [{ date: isoToday(), text: "追加した" }] });
        state.companies.push(c);
      }
      // 状況と段階はフォームにないので、同じ id の選考ルートから引き継ぐ
      const programs = data.programs.map((p) => {
        const old = programOf(c, p.id);
        return { ...p, state: old?.state || "plan", step: old?.step || "", ...(old?.waiting ? { waiting: true, waitingSince: old.waitingSince } : {}) };
      });
      Object.assign(c, structuredClone({ ...data, programs }));
      if (!c.salary) delete c.salary;
      if (!c.avgSalary) delete c.avgSalary;
      if (!c.priority) delete c.priority;
    }, `${data.name} を${isNew ? "追加" : "更新"}`, { keepView: true });
    if (saved) location.hash = `#/c/${slug}`;
    button.disabled = false;
    return;
  }

  if (form.id === "addev") {
    const c = bySlug(form.company.value);
    const e = readEvent(form.querySelector("fieldset.ev"));
    if (!c) return toast("企業を選んでください", true);
    if (!e.title) return toast("内容を入れてください（日付は空でもかまいません）", true);
    if (c.events.some((y) => y.title === e.title && y.date === e.date)) return toast("同じ日に同じ内容の予定がもうあります", true);
    const slug = c.slug;
    button.disabled = true;
    const saved = await commit(() => {
      const x = bySlug(slug);
      if (x && !x.events.some((y) => y.title === e.title && y.date === e.date)) x.events = [...x.events, { ...e }];
    }, `${c.name}: 予定「${e.title}」を追加`, { keepView: true });
    // 企業ページから来たら企業ページへ、ホームから来たらその日を選んだホームへ戻る
    // ホームに出ない企業（様子見・未設定など）の予定は、入れた予定が見える企業ページへ
    if (saved) location.hash = form.dataset.from === "company" || !onHome(bySlug(slug)) ? `#/c/${slug}` : homeHref({ d: e.date });
    button.disabled = false;
    return;
  }
}

// 戻るボタンなどで移るときも、書きかけがあれば確かめる（やめたら元の画面のまま）
let lastHash = location.hash;
// 正典と派生のグラフ: 触れているノードかESと、そこにつながる線・相手だけを濃く残す（指で触る画面では、押すとそのページへ移るので使わない）
function traceGraph(target) {
  const el = target?.closest?.("[data-graph] :is(.cg-node, .cg-kid)");
  document.querySelectorAll("[data-graph]").forEach((g) => {
    const on = !!el && g.contains(el);
    g.classList.toggle("has-on", on);
    g.querySelectorAll(".is-on").forEach((x) => x.classList.remove("is-on"));
    if (!on) return;
    el.classList.add("is-on");
    const key = el.dataset.k ? "k" : "es";
    const other = key === "k" ? "es" : "k";
    g.querySelectorAll(`path[data-${key}="${el.dataset[key]}"]`).forEach((p) => {
      p.classList.add("is-on");
      g.querySelector(`a[data-${other}="${p.dataset[other]}"]`)?.classList.add("is-on");
    });
  });
}
document.addEventListener("pointerover", (e) => e.pointerType === "mouse" && traceGraph(e.target));
document.addEventListener("focusin", (e) => e.target.matches?.(":focus-visible") && traceGraph(e.target));

window.addEventListener("hashchange", () => {
  if (isDirty() && !confirm(LEAVE)) {
    history.pushState(null, "", lastHash || "#/home");
    return;
  }
  // 企業ページの中で選考ルートを切り替えたときは、位置を保って開いたルートを見せる
  const same = (h) => h.match(/^#\/c\/([^/?]+)(?:\/([^/?]+))?$/);
  const a = same(lastHash);
  const b = same(location.hash);
  const inPage = a && b && a[1] === b[1] && a[2] !== "edit" && b[2] !== "edit";
  lastHash = location.hash;
  const back = !!history.state?.place; // 戻る・進むで来た画面は、render が読んでいた場所に戻す
  // 先に一番上へ。render が正典の事実（#/docs/canon/K1-A）などへ移したあとで、上に戻さない
  if (!back && !inPage) window.scrollTo(0, 0);
  render();
  if (!back && inPage) document.querySelector(".prog-list")?.scrollIntoView({ block: "nearest" });
});
