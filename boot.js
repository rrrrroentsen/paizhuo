// 牌桌 · boot — loads the engine and data with visible progress, then hands over to the interface.
(function () {
	"use strict";
	var VERSION = "1.8.0";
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
	var steps = [
		["runtime.js", "载入运行库…"],
		["engine.js", "载入规则引擎（约 8 MB，第一次会久一点）…"],
		["pilot.js", "载入对战核心…"],
		["core.js", "载入对战核心…"],
		["ui.js", "载入界面…"],
		["zh.js", "载入界面…"],
		["decks.js", "载入界面…"],
		["guide.js", "载入界面…"],
		["fx.js", "载入界面…"],
		["mat.js", "载入界面…"],
		["inspect.js", "载入界面…"],
		["theme.js", "载入界面…"],
		["tutor.js", "载入界面…"],
		["battle.js", "载入界面…"]
	];
	var dataFiles = ["cards.json", "decks.json", "prints.json", "meta.json", "guides.json"];
	var total = steps.length + dataFiles.length + 1, done = 0;

	function progress(label) {
		done++;
		if (label) text.textContent = label;
		bar.style.width = Math.min(100, Math.round(done / total * 100)) + "%";
	}
	function fail(what, err) {
		text.textContent = "载入失败";
		errBox.hidden = false;
		errBox.textContent = "";
		var p = document.createElement("p");
		p.textContent = "没能载入「" + what + "」。" + (navigator.onLine === false ? "现在好像没有网络；" : "") + "第一次打开需要联网把文件存到本机，之后可以离线使用。";
		var d = document.createElement("p");
		d.className = "boot-detail";
		d.textContent = String(err && err.message ? err.message : err || "");
		var b = document.createElement("button");
		b.type = "button";
		b.textContent = "重试";
		b.addEventListener("click", function () { location.reload(); });
		errBox.appendChild(p); errBox.appendChild(d); errBox.appendChild(b);
	}
	function loadScript(src) {
		return new Promise(function (resolve, reject) {
			var s = document.createElement("script");
			s.src = src + "?v=" + VERSION;
			s.async = false;
			s.onload = function () { resolve(); };
			s.onerror = function () { reject(new Error("脚本没有载入：" + src)); };
			document.head.appendChild(s);
		});
	}
	function loadJson(name) {
		return fetch(name + "?v=" + VERSION, { cache: "no-cache" }).then(function (r) {
			if (!r.ok) throw new Error(name + " 返回 " + r.status);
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
	chain.then(function () { current = "卡牌数据"; text.textContent = "载入卡牌数据…"; return dataPromise; })
		.then(function (arr) {
			current = "启动";
			text.textContent = "启动规则引擎…";
			return paint().then(function () {
				var data = { cards: arr[0], decks: arr[1], prints: arr[2], meta: arr[3], guides: arr[4], files: arr[3].files || {} };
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
