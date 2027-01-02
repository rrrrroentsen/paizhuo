// 牌桌 · service worker: keeps the app usable offline and remembers card pictures already seen.
"use strict";
const VERSION = "2.1.0";
const SHELL = "ptcgtable-shell-" + VERSION;
const IMG = "ptcgtable-img";
const IMG_MAX = 300;                       // pictures kept on the device (about 0.3 MB each)
// Every language's words and cards are kept, so that the language can be changed without a connection.
const FILES = ["./", "index.html", "app.css", "boot.js", "i18n.js", "lang-en.js", "lang-ja.js", "lang-zh.js", "runtime.js", "engine.js", "pilot.js", "cardfx.js", "core.js", "ui.js", "say.js", "decks.js", "guide.js", "fx.js", "mat.js", "inspect.js", "theme.js", "tutor.js", "league.js", "coin.js", "battle.js",
	"cards.json", "cards-en.json", "cards-ja.json", "decks.json", "prints.json", "meta.json", "guides.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-180.png"];
const SCOPE = new URL("./", self.location.href).pathname;

self.addEventListener("install", function (event) {
	event.waitUntil(caches.open(SHELL).then(function (cache) {
		return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); }));
	}));
});
self.addEventListener("activate", function (event) {
	event.waitUntil(caches.keys().then(function (keys) {
		return Promise.all(keys.filter(function (k) { return k.indexOf("ptcgtable-shell-") === 0 && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
	}));
});
self.addEventListener("message", function (event) { if (event.data === "skipWaiting") self.skipWaiting(); });

function fromShell(request) {
	return caches.open(SHELL).then(function (cache) {
		return cache.match(request, { ignoreSearch: true }).then(function (hit) {
			if (hit) return hit;
			return fetch(request).catch(function () {
				if (request.mode === "navigate") return cache.match("index.html");
				return Response.error();
			});
		});
	});
}
function trim(cache) {
	return cache.keys().then(function (keys) {
		if (keys.length <= IMG_MAX) return null;
		return Promise.all(keys.slice(0, keys.length - IMG_MAX).map(function (k) { return cache.delete(k); }));
	});
}
function picture(request) {
	return caches.open(IMG).then(function (cache) {
		return cache.match(request).then(function (hit) {
			if (hit) return hit;
			return fetch(request).then(function (res) {
				// only keep real, readable answers: an opaque one would count against storage at a padded size
				if (res && res.ok && res.type === "cors") { const copy = res.clone(); cache.put(request, copy).then(function () { return trim(cache); }).catch(function () { /* storage full: just skip */ }); }
				return res;
			});
		});
	});
}
self.addEventListener("fetch", function (event) {
	const request = event.request;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin === self.location.origin) {
		if (url.pathname.indexOf(SCOPE) !== 0) return;          // other tools on the same site are none of our business
		event.respondWith(fromShell(request));
		return;
	}
	// The card pictures are asked for in a way that lets the page read them ("cors"): those are kept. A picture of
	// another site that is merely shown (the larger picture of a card that is looked at, where that is switched on)
	// could not be kept anyway: it is left to the browser, as if this worker were not there.
	if (request.destination === "image" && url.protocol === "https:" && request.mode === "cors") event.respondWith(picture(request));
});
