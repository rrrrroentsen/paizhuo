// 牌桌 · boot — loads the engine and data with visible progress, then hands over to the interface.
(function () {
	"use strict";
	var VERSION = "2.1.0";
	// The language: what was chosen on this device (kept with the other preferences), else English. ?lang=zh in the
	// address chooses one (the interface keeps it and takes it out of the address when it starts).
	var LANGS = ["en", "zh", "ja"], lang = "en", asked = "";
	try {
		var m = /[?&]lang=(en|zh|ja)(?:&|#|$)/.exec(String(location.search || ""));
		if (m) asked = m[1];
		var kept = JSON.parse(window.localStorage.getItem("ptcgtable:v1:prefs") || "null");
		if (kept && LANGS.indexOf(kept.lang) >= 0) lang = kept.lang;
	} catch (e) { /* English */ }
	if (asked) lang = asked;
	window.PTCG_LANG = lang;
	window.PTCG_LANG_ASKED = asked;
	// what this file itself says, in the three languages (the rest of the words come with lang-en.js / lang-ja.js)
	// lang: off
	var W = {
		en: { html: "en", title: "PaiZhuo · card practice", about: "A personal practice table for a trading card game (unofficial)", name: "PaiZhuo", ready: "Getting ready…",
			runtime: "Loading the runtime…", engine: "Loading the rules engine (about 8 MB; the first time takes a while)…", core: "Loading the match core…", ui: "Loading the interface…",
			cards: "Loading the card data…", start: "Starting the rules engine…", failed: "Could not load", what: "Could not load “{0}”. ", offline: "There seems to be no network right now; ",
			first: "The first start needs a connection to store the files on this device; after that it works offline.", again: "Try again", script: "The script did not load: ", answered: " answered ",
			cardData: "the card data", starting: "starting" },
		zh: { html: "zh-CN", title: "牌桌 · 个人练牌", about: "个人用的集换式卡牌对战练习工具（非官方）", name: "牌桌", ready: "正在准备…",
			runtime: "载入运行库…", engine: "载入规则引擎（约 8 MB，第一次会久一点）…", core: "载入对战核心…", ui: "载入界面…",
			cards: "载入卡牌数据…", start: "启动规则引擎…", failed: "载入失败", what: "没能载入「{0}」。", offline: "现在好像没有网络；",
			first: "第一次打开需要联网把文件存到本机，之后可以离线使用。", again: "重试", script: "脚本没有载入：", answered: " 返回 ",
			cardData: "卡牌数据", starting: "启动" },
		ja: { html: "ja", title: "PaiZhuo · カード対戦の練習", about: "トレーディングカードゲームの対戦を一人で練習するためのツール（非公式）", name: "PaiZhuo", ready: "準備しています…",
			runtime: "ランタイムを読み込んでいます…", engine: "ルールエンジンを読み込んでいます（約 8 MB。初回は少し時間がかかります）…", core: "対戦の中核を読み込んでいます…", ui: "画面を読み込んでいます…",
			cards: "カードデータを読み込んでいます…", start: "ルールエンジンを起動しています…", failed: "読み込めませんでした", what: "「{0}」を読み込めませんでした。", offline: "いまネットワークにつながっていないようです。",
			first: "初回はファイルを端末に保存するため通信が必要です。そのあとはオフラインで使えます。", again: "もう一度", script: "スクリプトを読み込めませんでした：", answered: " の応答 ",
			cardData: "カードデータ", starting: "起動" }
	}[lang];
	// lang: on
	try {
		document.documentElement.lang = W.html;
		document.title = W.title;
		var about = document.querySelector('meta[name="description"]'); if (about) about.setAttribute("content", W.about);
		var appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (appTitle) appTitle.setAttribute("content", W.name);
		var bootName = document.querySelector(".boot-name"); if (bootName) bootName.textContent = W.name;
	} catch (e) { /* the page stays as it was written */ }
	// The look chosen last time goes on before anything is drawn (theme.js keeps this copy and puts the look on again
	// when the interface starts). A device that never chose one has no copy and stays as the stylesheet is.
	try {
		var look = JSON.parse(window.localStorage.getItem("ptcgtable:v1:look") || "null");
		if (look && look.v === 1 && look.main) {
			var lightNow = !!(look.auto && look.light && window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches);
			var pal = lightNow ? look.light : look.main, rootStyle = document.documentElement.style;
			for (var name in pal.vars) {
				if (!Object.prototype.hasOwnProperty.call(pal.vars, name) || !/^--[a-z0-9-]{1,24}$/.test(name)) continue;
				var value = String(pal.vars[name]);
				if (/^[#(),.% a-zA-Z0-9-]{1,48}$/.test(value) && !/url|expression|var\(/i.test(value)) rootStyle.setProperty(name, value);      // colours, numbers and shadows only
			}
			if (pal.scheme === "light" || pal.scheme === "dark") rootStyle.colorScheme = pal.scheme;
			var themeColor = document.querySelector('meta[name="theme-color"]');
			if (themeColor && /^#[0-9a-f]{6}$/.test(String(pal.color))) themeColor.setAttribute("content", pal.color);
		}
	} catch (e) { /* the interface puts the look on when it starts */ }
	var text = document.getElementById("boot-text");
	var bar = document.getElementById("boot-bar");
	var errBox = document.getElementById("boot-err");
	text.textContent = W.ready;
	var steps = [
		["i18n.js", W.runtime],
		["runtime.js", W.runtime],
		["engine.js", W.engine],
		["pilot.js", W.core],
		["cardfx.js", W.core],
		["core.js", W.core],
		["ui.js", W.ui],
		["say.js", W.ui],
		["decks.js", W.ui],
		["guide.js", W.ui],
		["fx.js", W.ui],
		["mat.js", W.ui],
		["inspect.js", W.ui],
		["theme.js", W.ui],
		["tutor.js", W.ui],
		["league.js", W.ui],
		["coin.js", W.ui],
		["battle.js", W.ui]
	];
	// The words of the language in use (for Chinese: only what the rules engine says in English, the interface itself
	// is written in Chinese) and, for another language, its cards.
	steps.splice(1, 0, ["lang-" + lang + ".js", W.runtime]);
	var dataFiles = ["cards.json", "decks.json", "prints.json", "meta.json", "guides.json"];
	if (lang !== "zh") dataFiles.push("cards-" + lang + ".json");
	var total = steps.length + dataFiles.length + 1, done = 0;

	function progress(label) {
		done++;
		if (label) text.textContent = label;
		bar.style.width = Math.min(100, Math.round(done / total * 100)) + "%";
	}
	function fail(what, err) {
		text.textContent = W.failed;
		errBox.hidden = false;
		errBox.textContent = "";
		var p = document.createElement("p");
		p.textContent = W.what.replace("{0}", what) + (navigator.onLine === false ? W.offline : "") + W.first;
		var d = document.createElement("p");
		d.className = "boot-detail";
		d.textContent = String(err && err.message ? err.message : err || "");
		var b = document.createElement("button");
		b.type = "button";
		b.textContent = W.again;
		b.addEventListener("click", function () { location.reload(); });
		errBox.appendChild(p); errBox.appendChild(d); errBox.appendChild(b);
	}
	function loadScript(src) {
		return new Promise(function (resolve, reject) {
			var s = document.createElement("script");
			s.src = src + "?v=" + VERSION;
			s.async = false;
			s.onload = function () { resolve(); };
			s.onerror = function () { reject(new Error(W.script + src)); };
			document.head.appendChild(s);
		});
	}
	function loadJson(name) {
		return fetch(name + "?v=" + VERSION, { cache: "no-cache" }).then(function (r) {
			if (!r.ok) throw new Error(name + W.answered + r.status);
			return r.json();
		}).then(function (j) { progress(""); return j; });
	}
	// let the browser paint between heavy steps so the bar actually moves
	function paint() { return new Promise(function (r) { requestAnimationFrame(function () { setTimeout(r, 0); }); }); }

	var current = "";
	var dataPromise = Promise.all(dataFiles.map(function (n) { return loadJson(n).catch(function (e) { e.file = n; throw e; }); }));
	var chain = Promise.resolve();
	steps.forEach(function (st) {
		chain = chain.then(function () { current = st[0]; text.textContent = st[1]; return paint(); })
			.then(function () { return loadScript(st[0]); })
			.then(function () { progress(""); });
	});
	chain.then(function () { current = W.cardData; text.textContent = W.cards; return dataPromise; })
		.then(function (arr) {
			current = W.starting;
			text.textContent = W.start;
			return paint().then(function () {
				var data = { cards: arr[0], decks: arr[1], prints: arr[2], meta: arr[3], guides: arr[4], files: arr[3].files || {}, cardsLang: arr[5] || null };
				window.App.start({ GD: window.GD, PTCG: window.PTCG, data: data, version: VERSION });
				progress("");
				document.getElementById("boot").remove();
				document.getElementById("app").hidden = false;
			});
		})
		.catch(function (e) { fail(e && e.file ? e.file : current, e); });

	// offline support; a newer version waits until the person agrees to switch
	if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
		window.addEventListener("load", function () {
			navigator.serviceWorker.register("sw.js").then(function (reg) {
				function offer(worker) {
					if (!worker || !navigator.serviceWorker.controller) return;
					var go = function () { worker.postMessage("skipWaiting"); };
					if (window.App && window.App.offerUpdate) window.App.offerUpdate(go);
					else window.__ptcgUpdate = go;          // the interface is not up yet; it picks this up when it starts
				}
				if (reg.waiting) offer(reg.waiting);
				reg.addEventListener("updatefound", function () {
					var w = reg.installing;
					if (!w) return;
					w.addEventListener("statechange", function () { if (w.state === "installed") offer(w); });
				});
			}).catch(function () { /* offline support is optional */ });
			var reloaded = false;
			navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloaded) return; reloaded = true; location.reload(); });
		});
	}
})();
