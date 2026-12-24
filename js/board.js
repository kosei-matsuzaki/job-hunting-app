// 企業一覧のボード: カードをつかんで別の列へ動かす（志望度を変える・見送りにする）

import { moveCompany } from "./actions.js";
import { render, route } from "./render.js";
import { boardWide } from "./views/companies.js";

let held = ""; // つかんでいる企業の slug
const laneOf = (ev) => (held ? ev.target.closest?.("[data-lane]") : null);
const mark = (lane) => document.querySelectorAll(".lane.over").forEach((x) => x !== lane && x.classList.remove("over"));

document.addEventListener("dragstart", (ev) => {
  const card = ev.target.closest?.("[data-card]");
  if (!card) return;
  held = card.dataset.card;
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", card.querySelector(".co-name").textContent);
  // つかんだ絵ができてから薄くする
  requestAnimationFrame(() => card.classList.add("dragging"));
});
document.addEventListener("dragover", (ev) => {
  const lane = laneOf(ev);
  mark(lane);
  if (!lane) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
  lane.classList.add("over");
});
document.addEventListener("drop", (ev) => {
  const lane = laneOf(ev);
  if (!lane) return;
  ev.preventDefault();
  const slug = held;
  held = "";
  mark(null);
  moveCompany(slug, lane.dataset.lane);
});
document.addEventListener("dragend", () => {
  held = "";
  mark(null);
  document.querySelectorAll(".dragging").forEach((x) => x.classList.remove("dragging"));
});

// 窓の幅が変わって、タブとボードが入れ替わるとき
boardWide.addEventListener("change", () => route().parts[0] === "companies" && render());
