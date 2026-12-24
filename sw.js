// アプリの画面だけを端末に残し、電波がなくても開けるようにする。
// GitHub API（データ）は扱わない。データの控えは js/data.js が端末内に持つ。
const CACHE = "shukatsu-board-v43";
const SHELL = [
  "./", "index.html", "icon.svg", "manifest.webmanifest",
  ...["base", "parts", "home", "calendar", "companies", "company", "edit", "docs", "search", "settings"].map((n) => `css/${n}.css`),
  ...["main", "events", "board", "actions", "render", "data", "github", "store", "config", "dates", "model", "parts", "toast", "md", "canon"].map((n) => `js/${n}.js`),
  "js/views/modals.js",
  ...["home", "agenda", "sheet", "calendar", "companies", "company", "edit", "docs", "search", "settings"].map((n) => `js/views/${n}.js`),
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

// 画面は常に新しいものを取りに行き、取れなかったときだけ控えを使う
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !FONT_HOSTS.includes(url.hostname)) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok || response.type === "opaque") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) || caches.match("index.html")),
  );
});
