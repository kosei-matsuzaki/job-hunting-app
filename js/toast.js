// 知らせ（トースト）とコピー

import { esc } from "./md.js";

let toastTimer;

let toastAction = null;

function hide(el) {
  el.classList.remove("show");
  if (el.hidePopover && el.matches(":popover-open")) el.hidePopover();
}

// action を渡すと「元に戻す」ボタン付きで少し長めに出す
export function toast(message, isError = false, action = null) {
  const el = document.getElementById("toast");
  toastAction = action;
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button class="toast-btn" data-toast-action>${esc(action.label)}</button>` : ""}`;
  el.classList.toggle("error", isError);
  el.classList.toggle("actionable", !!action);
  // 開いているシート・モーダルの上にも出るように（popover は最前面の層に入る）
  if (el.showPopover) {
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    hide(el);
    toastAction = null;
  }, isError ? 6000 : action ? 6000 : 2200);
}

export async function copy(text, label = "") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast(label ? `${label}をコピーしました` : "コピーしました");
}

// トーストのボタンが押されたとき、出していた操作を受け取る（1回だけ）
export function takeToastAction() {
  const action = toastAction;
  toastAction = null;
  hide(document.getElementById("toast"));
  return action;
}
