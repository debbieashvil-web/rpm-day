/* Offline cache for the bank app only. Scope is this folder. */
var CACHE = "slb-static-v12";
var ASSETS = [
  "./",
  "./index.html",
  "./app.css",
  "./app.js",
  "./logic.js",
  "./sync.js",
  "./browser.js",
  "./songbird.js",
  "./coins.js",
  "./tasks.json",
  "./tasks-general.json",
  "./seed-nov16.json",
  "./manifest.webmanifest",
  "./coins/oak.png",
  "./coins/ember.png",
  "./coins/copper-key.png",
  "./coins/teachers-bell.png",
  "./coins/still-water.png",
  "./coins/songbird.png",
  "./coins/warm-bread.png",
  "./coins/candlelight.png",
  "./coins/hearth.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(ASSETS);
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function manifestPlayer(url) {
  try {
    var parsed = new URL(url);
    if (parsed.pathname.slice(-20) !== "manifest.webmanifest") return "";
    var id = String(parsed.searchParams.get("player") || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(id)) return "";
    return id;
  } catch (e) {
    return "";
  }
}

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  var player = manifestPlayer(event.request.url);
  if (player) {
    event.respondWith(fetch(new URL("./manifest.webmanifest", self.location).toString()).then(function (res) {
      return res.json();
    }).then(function (data) {
      data.start_url = "./index.html?player=" + player;
      data.id = "./?player=" + player;
      return new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-cache" }
      });
    }).catch(function () {
      return caches.match("./manifest.webmanifest");
    }));
    return;
  }
  event.respondWith(fetch(event.request).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
    return res;
  }).catch(function () {
    return caches.match(event.request).then(function (hit) {
      return hit || caches.match("./index.html");
    });
  }));
});
