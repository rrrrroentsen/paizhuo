// 牌桌 · the coin (2.1.0): which coin is tossed at the table, a coin of the player's own making, and a coin taken
// in hand - turned about, flipped over, tossed.
// Everything here is what a coin LOOKS like. How a toss at the table comes out is decided by the engine, as it
// always was; the toss in the viewer is a toss of its own (Math.random) and has nothing to do with any match.
// The coins, their metals and the signs on them are drawn here from plain shapes and belong to no game.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon, clear = App.clear;
let core = null;
App.initCoin = function (c) { core = c; };
const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs, kids) {
	const el = document.createElementNS(NS, tag);
	for (const k of Object.keys(attrs || {})) if (attrs[k] != null) el.setAttribute(k, String(attrs[k]));
	for (const kid of kids || []) if (kid) el.appendChild(kid);
	return el;
}

// ------------------------------------------------------------------ what coins are made of
// a metal: the light, the middle and the deep tone of its face, its rim, and the tone a sign is raised in
const METALS = {
	brass: { name: T("黄铜"), c: ["#fff1bf", "#e2b24a", "#9a6c14"], rim: "#7d560d", ink: "#6b4a0a" },
	silver: { name: T("白银"), c: ["#ffffff", "#c9d2da", "#7e8a96"], rim: "#5f6b77", ink: "#4d5863" },
	copper: { name: T("赤铜"), c: ["#ffd9c2", "#d9824f", "#8a3f1c"], rim: "#6c2f13", ink: "#5e2810" },
	jade: { name: T("青玉"), c: ["#dcffe6", "#63b98a", "#25694a"], rim: "#1c5239", ink: "#164430" },
	azure: { name: T("蓝钢"), c: ["#dbeeff", "#5d9fe0", "#24558f"], rim: "#1b4373", ink: "#153762" },
	violet: { name: T("紫晶"), c: ["#f1e2ff", "#a678d8", "#573088"], rim: "#44236c", ink: "#3a1d5e" },
	onyx: { name: T("玄铁"), c: ["#8d98a3", "#3b444d", "#14191e"], rim: "#c79a3a", ink: "#e8c060" },
	rose: { name: T("蔷薇金"), c: ["#ffe6e6", "#e59a9c", "#a35058"], rim: "#853c44", ink: "#6f2f37" },
};
// a sign for the front: strokes and shapes on a field of 100 x 100, each drawn to lie within the middle of the face
const SIGNS = {
	// (the tool's own mark: three cards held as a fan - the two behind as outlines, the one in front solid)
	fan: { name: T("牌扇"), parts: [["M40.9 31.2L26.1 37.2L38.8 68.7L53.7 62.7z", false], ["M59.1 31.2L73.9 37.2L61.2 68.7L46.3 62.7z", false], ["M42 26h16v37H42z", true]] },
	star: { name: T("星"), d: "M50 24l7.6 17.6 19.1 1.8-14.4 12.6 4.3 18.7L50 64.8 33.4 74.7l4.3-18.7-14.4-12.6 19.1-1.8z", fill: true },
	flame: { name: T("火焰"), d: "M50 22c4 12 20 19 20 35a20 20 0 0 1-40 0c0-8 4-14 8-18 1 6 4 9 8 11-2-10 1-21 4-28z", fill: true },
	leaf: { name: T("叶"), d: "M28 72c-2-26 14-46 46-46 2 30-16 48-46 46zM28 72l30-30", fill: false },
	wave: { name: T("波浪"), d: "M22 42c7-9 14-9 21 0s14 9 21 0 14-9 14 0M22 58c7-9 14-9 21 0s14 9 21 0 14-9 14 0", fill: false },
	moon: { name: T("月"), d: "M62 24a27 27 0 1 0 14 40 22 22 0 0 1-14-40z", fill: true },
	bolt: { name: T("闪电"), d: "M56 20L30 56h17l-4 24 27-37H53z", fill: true },
	crown: { name: T("王冠"), d: "M24 68h52M26 68l-4-32 16 14 12-24 12 24 16-14-4 32z", fill: false },
	cat: { name: T("猫"), d: "M28 34l4-14 13 9a22 22 0 0 1 10 0l13-9 4 14a25 25 0 1 1-44 0zM41 50v3M59 50v3M46 60l4 3 4-3", fill: false },
	heart: { name: T("心"), d: "M50 76C26 60 24 46 24 40a13 13 0 0 1 26-3 13 13 0 0 1 26 3c0 6-2 20-26 36z", fill: true },
	gem: { name: T("宝石"), d: "M36 28h28l12 14-26 32-26-32zM24 42h52M36 28l6 14 8 32 8-32 6-14", fill: false },
	sun: { name: T("太阳"), d: "M50 36a14 14 0 1 0 0 28 14 14 0 0 0 0-28zM50 20v7M50 73v7M20 50h7M73 50h7M29 29l5 5M66 66l5 5M71 29l-5 5M34 66l-5 5", fill: false },
};
// what is on the back: a pattern, so that the two sides are told apart by more than a picture
const PATS = {
	rings: { name: T("环纹") }, rays: { name: T("光芒") }, stars: { name: T("星点") }, weave: { name: T("织纹") }, plain: { name: T("素面") },
};
// the coins the tool brings
const COINS = [
	{ id: "brass", name: T("牌桌"), metal: "brass", head: "fan", tail: "rings" },
	{ id: "silver", name: T("银星"), metal: "silver", head: "star", tail: "rays" },
	{ id: "copper", name: T("赤焰"), metal: "copper", head: "flame", tail: "rings" },
	{ id: "jade", name: T("青叶"), metal: "jade", head: "leaf", tail: "weave" },
	{ id: "azure", name: T("潮汐"), metal: "azure", head: "wave", tail: "rays" },
	{ id: "violet", name: T("夜月"), metal: "violet", head: "moon", tail: "stars" },
	{ id: "onyx", name: T("雷霆"), metal: "onyx", head: "bolt", tail: "rings" },
	{ id: "rose", name: T("小猫"), metal: "rose", head: "cat", tail: "stars" },
];
// what a stored choice comes to: { id, name, metal, head: { sign } | { pic }, tail: { sign } | { pic } }
function resolve(c) {
	c = c || (core ? core.coin() : { id: "brass" });
	if (c.id === "diy") return { id: "diy", name: T("我做的硬币"), metal: METALS[c.metal] ? c.metal : "brass", head: c.head && (c.head.pic || SIGNS[c.head.sign]) ? c.head : { sign: "fan" }, tail: c.tail && (c.tail.pic || PATS[c.tail.sign]) ? c.tail : { sign: "rings" } };
	const b = COINS.find(function (x) { return x.id === c.id; }) || COINS[0];
	return { id: b.id, name: b.name, metal: b.metal, head: { sign: b.head }, tail: { sign: b.tail } };
}

// ------------------------------------------------------------------ drawing a face
let serial = 0;
function pattern(kind, ink) {
	const g = svg("g", { fill: "none", stroke: ink, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.75 });
	if (kind === "rings") for (const r of [10, 18, 26, 34]) g.appendChild(svg("circle", { cx: 50, cy: 50, r: r }));
	else if (kind === "rays") { for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; g.appendChild(svg("path", { d: "M" + (50 + Math.cos(a) * 10).toFixed(1) + " " + (50 + Math.sin(a) * 10).toFixed(1) + "L" + (50 + Math.cos(a) * 34).toFixed(1) + " " + (50 + Math.sin(a) * 34).toFixed(1) })); } g.appendChild(svg("circle", { cx: 50, cy: 50, r: 6 })); }
	else if (kind === "stars") { g.setAttribute("fill", ink); g.setAttribute("stroke", "none"); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = i % 2 ? 30 : 20; g.appendChild(svg("circle", { cx: (50 + Math.cos(a) * r).toFixed(1), cy: (50 + Math.sin(a) * r).toFixed(1), r: i % 2 ? 2 : 2.8 })); } g.appendChild(svg("circle", { cx: 50, cy: 50, r: 4.5 })); }
	else if (kind === "weave") { for (let i = -3; i <= 3; i++) { g.appendChild(svg("path", { d: "M" + (50 + i * 9 - 30) + " 80L" + (50 + i * 9 + 30) + " 20" })); g.appendChild(svg("path", { d: "M" + (50 + i * 9 - 30) + " 20L" + (50 + i * 9 + 30) + " 80" })); } }
	return g;
}
// one side of a coin as a picture that fills its box (side: "head" / "tail")
function face(side, size, coin) {
	const c = resolve(coin), m = METALS[c.metal] || METALS.brass, id = "coin" + (++serial), what = side === "tail" ? c.tail : c.head;
	const kids = [svg("defs", null, [
		svg("radialGradient", { id: id + "f", cx: "36%", cy: "30%", r: "80%" }, [svg("stop", { offset: 0, "stop-color": m.c[0] }), svg("stop", { offset: 0.55, "stop-color": m.c[1] }), svg("stop", { offset: 1, "stop-color": m.c[2] })]),
		svg("linearGradient", { id: id + "r", x1: 0, y1: 0, x2: 1, y2: 1 }, [svg("stop", { offset: 0, "stop-color": m.c[0] }), svg("stop", { offset: 0.5, "stop-color": m.rim }), svg("stop", { offset: 1, "stop-color": m.c[1] })]),
		svg("clipPath", { id: id + "c" }, [svg("circle", { cx: 50, cy: 50, r: 38 })]),
	])];
	kids.push(svg("circle", { cx: 50, cy: 50, r: 49.5, fill: "url(#" + id + "r)" }));
	kids.push(svg("circle", { cx: 50, cy: 50, r: 46.5, fill: "none", stroke: "rgba(0,0,0,.28)", "stroke-width": 3, "stroke-dasharray": "1.6 2.1" }));       // the milled edge
	kids.push(svg("circle", { cx: 50, cy: 50, r: 43, fill: "url(#" + id + "f)" }));
	kids.push(svg("circle", { cx: 50, cy: 50, r: 39, fill: "none", stroke: "rgba(255,255,255,.45)", "stroke-width": 1 }));
	kids.push(svg("circle", { cx: 50, cy: 50, r: 40.2, fill: "none", stroke: "rgba(0,0,0,.25)", "stroke-width": 1 }));
	if (what.pic) {
		kids.push(svg("image", { href: what.pic, x: 12, y: 12, width: 76, height: 76, "clip-path": "url(#" + id + "c)", preserveAspectRatio: "xMidYMid slice" }));
		kids.push(svg("circle", { cx: 50, cy: 50, r: 38, fill: "none", stroke: m.rim, "stroke-width": 1.5 }));
	} else if (side === "tail") { const g = pattern(PATS[what.sign] ? what.sign : "rings", m.ink); g.setAttribute("clip-path", "url(#" + id + "c)"); kids.push(g); }      // (a pattern ends where the field of the coin ends)
	else {
		// a sign is one shape or several, each solid or drawn as a line; raised: a light edge above and to the left, then the shape itself
		const s = SIGNS[what.sign] || SIGNS.fan, parts = s.parts || [[s.d, s.fill]];
		const line = function (colour, w) { return { fill: "none", stroke: colour, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round" }; };
		for (const p of parts) {
			kids.push(svg("path", Object.assign({ d: p[0], transform: "translate(-.9 -.9)", opacity: 0.5 }, p[1] ? { fill: "#fff" } : line("#fff", s.parts ? 3.4 : 4.2))));
			kids.push(svg("path", Object.assign({ d: p[0] }, p[1] ? { fill: m.ink, stroke: m.ink, "stroke-width": 1.5, "stroke-linejoin": "round" } : line(m.ink, s.parts ? 3.4 : 4.2))));
		}
	}
	kids.push(svg("path", { d: "M14 44a37 37 0 0 1 60-24 44 44 0 0 0-60 24z", fill: "#fff", opacity: 0.22 }));          // the light on it
	const el = svg("svg", { viewBox: "0 0 100 100", class: "coin-face coin-" + side, "aria-hidden": "true" }, kids);
	if (size) { el.setAttribute("width", size); el.setAttribute("height", size); }
	return el;
}
// a coin as a thing with two sides and an edge, to be turned: { el, set(yaw, pitch) }
function solid(coin) {
	const c = resolve(coin), m = METALS[c.metal] || METALS.brass;
	const body = h("div", { class: "coin-body" });
	for (let i = -4; i <= 4; i++) body.appendChild(h("i", { class: "coin-edge", style: { background: i % 2 ? m.rim : m.c[2], transform: "translateZ(calc(var(--coin-t) * " + (i / 9).toFixed(3) + "))" } }));
	body.appendChild(h("div", { class: "coin-side coin-front" }, face("head", 0, coin)));
	body.appendChild(h("div", { class: "coin-side coin-back" }, face("tail", 0, coin)));
	const el = h("div", { class: "coin3d" }, body);
	return { el: el, body: body, set: function (yaw, pitch) { body.style.transform = "rotateX(" + pitch.toFixed(2) + "deg) rotateY(" + yaw.toFixed(2) + "deg)"; } };
}
const nameOf = function (coin) { return resolve(coin).name; };

// ------------------------------------------------------------------ a coin in hand: turn it, flip it, toss it
let viewer = null, shutViewer = null;
function view() {
	if (viewer) return;
	let yaw = -18, pitch = 12, drag = null, tossing = false;
	const stage = h("div", { class: "coinv-stage" }), said = h("p", { class: "coinv-said", "aria-live": "polite" });
	let thing = null;
	const fill = function () { clear(stage); thing = solid(); stage.appendChild(thing.el); thing.set(yaw, pitch); title.textContent = nameOf(); };
	const title = h("b", { class: "coinv-title" });
	const still = function () { thing.body.style.transition = "none"; };
	const glide = function (ms) { thing.body.style.transition = "transform " + ms + "ms cubic-bezier(.2,.8,.2,1)"; };
	const calm = function () { return document.documentElement.hasAttribute("data-calm") || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); };
	const home = function () { if (tossing) return; glide(320); yaw = Math.round(yaw / 360) * 360 - 18; pitch = 12; thing.set(yaw, pitch); said.textContent = ""; };
	const flip = function () { if (tossing) return; glide(460); yaw += 180; thing.set(yaw, pitch); said.textContent = ""; };
	// a toss: the coin goes up, turns over a few times and comes down on one side - by chance, and only here
	const toss = function () {
		if (tossing) return;
		tossing = true; said.textContent = "";
		const heads = Math.random() < 0.5, turns = calm() ? 0 : 5, ms = calm() ? 10 : 1150;
		// (whole turns head over heels - and, for tails, half a turn about the other axis on the way: it lands the right way up)
		const y0 = Math.round(yaw / 360) * 360, y1 = y0 + (heads ? 0 : 180), from = pitch, to = turns * 360;
		still(); thing.set(y0, from);
		const el = thing.el, done = function () { yaw = y1; pitch = 0; still(); thing.set(yaw, pitch); tossing = false; said.textContent = heads ? T("正面") : T("反面"); };
		if (!turns || typeof el.animate !== "function") { done(); return; }
		thing.body.animate([{ transform: "rotateX(" + from + "deg) rotateY(" + y0 + "deg)" }, { transform: "rotateX(" + to + "deg) rotateY(" + y1 + "deg)" }], { duration: ms, easing: "cubic-bezier(.25,.7,.3,1)" });
		const a = el.animate([{ transform: "translateY(0) scale(1)" }, { transform: "translateY(-34%) scale(1.12)", offset: 0.42 }, { transform: "translateY(0) scale(1)" }], { duration: ms, easing: "cubic-bezier(.3,.1,.4,1)" });
		a.onfinish = done; a.oncancel = done;
	};
	const close = function () { if (!viewer) return; const v = viewer; viewer = null; if (App.cover) App.cover(false); document.removeEventListener("keydown", onKey, true); v.classList.remove("in"); setTimeout(function () { v.remove(); }, 200); };
	// (a sheet opened from here - the chooser - lies over the coin: the keys are then its own)
	const covered = function () { for (let n = viewer && viewer.nextElementSibling; n; n = n.nextElementSibling) if (n.classList.contains("sheet-wrap") && !n.classList.contains("out")) return true; return false; };
	const onKey = function (e) {
		if (covered()) return;
		if (e.key === "Escape") { e.stopPropagation(); close(); }
		else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { glide(160); yaw += e.key === "ArrowLeft" ? -20 : 20; thing.set(yaw, pitch); }
		else if (e.key === " " || e.key === "Enter") { if (document.activeElement && document.activeElement.tagName === "BUTTON") return; e.preventDefault(); toss(); }
	};
	const btn = function (act, ic, label, fn) { return h("button", { type: "button", class: "btn btn-plain coinv-btn", "data-coin": act, onclick: fn }, icon(ic), h("span", { text: label })); };
	const el = h("div", { class: "coinv", role: "dialog", "aria-modal": "true", "aria-label": T("硬币检视") },
		h("div", { class: "coinv-head" }, h("span", { class: "coinv-name" }, title, h("small", { text: T("拖动可以转动；点「抛一次」看它落在哪一面") })),
			h("button", { type: "button", class: "btn-icon coinv-close", "data-coin": "close", "aria-label": T("关闭"), onclick: close }, icon("close"))),
		stage, said,
		h("div", { class: "coinv-foot" }, btn("home", "target", T("回正"), home), btn("flip", "flip", T("翻面"), flip), btn("toss", "dice", T("抛一次"), toss),
			btn("pick", "swap", T("换硬币"), function () { picker({ onClose: fill }); })));
	stage.addEventListener("pointerdown", function (e) { if (tossing) return; drag = { x: e.clientX, y: e.clientY, yaw: yaw, pitch: pitch }; still(); try { stage.setPointerCapture(e.pointerId); } catch (err) { /* not needed */ } });
	stage.addEventListener("pointermove", function (e) { if (!drag) return; yaw = drag.yaw + (e.clientX - drag.x) * 0.7; pitch = Math.max(-70, Math.min(70, drag.pitch - (e.clientY - drag.y) * 0.5)); thing.set(yaw, pitch); });
	const lift = function () { drag = null; };
	stage.addEventListener("pointerup", lift); stage.addEventListener("pointercancel", lift);
	document.getElementById("layer").appendChild(el);
	viewer = el; shutViewer = close;
	if (App.cover) App.cover(true);                                        // (the page behind does not scroll meanwhile: ui.js)
	fill();
	document.addEventListener("keydown", onKey, true);
	requestAnimationFrame(function () { el.classList.add("in"); });
}

// ------------------------------------------------------------------ choosing one, making one
function tile(coin, label, on, onPick, key) {
	return h("button", { type: "button", class: "coin-tile" + (on ? " on" : ""), "data-coin": key, "aria-pressed": on ? "true" : "false", onclick: onPick }, h("span", { class: "coin-tile-pic" }, face("head", 0, coin)), h("span", { class: "coin-tile-name", text: label }));
}
function picker(o) {
	o = o || {};
	const grid = h("div", { class: "coin-grid" });
	const fill = function () {
		clear(grid);
		const now = core.coin();
		for (const b of COINS) grid.appendChild(tile({ id: b.id }, b.name, now.id === b.id, function () { core.setCoin({ id: b.id }); fill(); }, b.id));
		const mine = lastDiy();
		grid.appendChild(mine ? tile(mine, T("我做的硬币"), now.id === "diy", function () { core.setCoin(mine); fill(); }, "diy")
			: h("button", { type: "button", class: "coin-tile coin-tile-new", "data-coin": "diy", onclick: function () { editor({ onDone: fill }); } }, h("span", { class: "coin-tile-pic" }, icon("plus")), h("span", { class: "coin-tile-name", text: T("自己做一枚") })));
	};
	fill();
	const sheet = App.sheet({ title: T("硬币"), sub: T("对战里投的就是选中的这一枚。只换外观，投出正面还是反面不受影响。"), className: "sheet-coin", body: [grid],
		buttons: [{ label: T("自己做一枚"), icon: "edit", kind: "plain", act: "coin-edit", onClick: function () { editor({ onDone: fill }); } }, { label: T("立体检视"), icon: "cube", kind: "plain", act: "coin-view", onClick: function () { view(); } }, { label: T("完成"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }],
		onClose: function (why) { if (o.onClose) o.onClose(why); } });
	return sheet;
}
// The coin of the player's own making stays when another coin is chosen (core.js), so that it can be chosen again.
function lastDiy() { const now = core.coin(); return now.id === "diy" ? now : core.coinDiy(); }
// a picture of the player's becomes a coin face: the middle of it, as a small square JPEG, as text
function readFace(file) {
	return new Promise(function (resolve, reject) {
		const bad = function () { reject(new Error(T("这张图片打不开。换一张 JPG 或 PNG 试试。"))); };
		const src = URL.createObjectURL(file), img = new Image();
		img.onerror = function () { URL.revokeObjectURL(src); bad(); };
		img.onload = function () {
			URL.revokeObjectURL(src);
			const w = img.naturalWidth, hh = img.naturalHeight, s = Math.min(w, hh);
			if (!s) { bad(); return; }
			for (const size of [256, 192, 128]) for (const q of [0.84, 0.7]) {
				const cv = document.createElement("canvas");
				cv.width = size; cv.height = size;
				const ctx = cv.getContext("2d");
				ctx.fillStyle = "#1c2a25"; ctx.fillRect(0, 0, size, size);
				ctx.drawImage(img, (w - s) / 2, (hh - s) / 2, s, s, 0, 0, size, size);
				let text = "";
				try { text = cv.toDataURL("image/jpeg", q); } catch (e) { bad(); return; }
				if (text.length <= 90000 && text.indexOf("data:image/jpeg;base64,") === 0) { resolve(text); return; }
			}
			bad();
		};
		img.src = src;
	});
}
// what a draft is once it is kept (the same fields, in the same order, as core.js stores them)
function cleanOf(d) { const side = function (x) { return x.pic ? { pic: x.pic } : { sign: x.sign }; }; return { id: "diy", metal: d.metal, head: side(d.head), tail: side(d.tail) }; }
function editor(o) {
	o = o || {};
	const start = lastDiy() || { id: "diy", metal: "brass", head: { sign: "star" }, tail: { sign: "rings" } };
	const draft = JSON.parse(JSON.stringify(start));
	const show = h("div", { class: "coin-show" }), metals = h("div", { class: "coin-opts coin-metals", role: "radiogroup", "aria-label": T("材质") }), heads = h("div", { class: "coin-opts", role: "radiogroup", "aria-label": T("正面") }), tails = h("div", { class: "coin-opts", role: "radiogroup", "aria-label": T("反面") });
	let shownSide = "head";
	const file = function (side) {
		const input = h("input", { type: "file", accept: "image/*", class: "sr", "aria-label": T("上传图片") });
		input.addEventListener("change", function () {
			const f = input.files && input.files[0];
			if (!f) return;
			readFace(f).then(function (text) { draft[side] = { pic: text }; shownSide = side; paint(); }, function (e) { App.toast(String(e && e.message ? e.message : e), 3200, "bad"); });
			input.value = "";
		});
		return input;
	};
	const upHead = file("head"), upTail = file("tail");
	const opt = function (on, pic, label, fn, key) { return h("button", { type: "button", class: "coin-opt" + (on ? " on" : ""), role: "radio", "aria-checked": on ? "true" : "false", "aria-label": label, title: label, "data-opt": key, onclick: fn }, pic); };
	function paint() {
		clear(show);
		show.appendChild(h("div", { class: "coin-show-pic" }, face(shownSide, 0, draft)));
		show.appendChild(h("div", { class: "coin-show-side" },
			h("div", { class: "seg", role: "radiogroup", "aria-label": T("看哪一面") },
				h("button", { type: "button", class: "seg-item" + (shownSide === "head" ? " on" : ""), role: "radio", "aria-checked": shownSide === "head" ? "true" : "false", onclick: function () { shownSide = "head"; paint(); } }, T("正面")),
				h("button", { type: "button", class: "seg-item" + (shownSide === "tail" ? " on" : ""), role: "radio", "aria-checked": shownSide === "tail" ? "true" : "false", onclick: function () { shownSide = "tail"; paint(); } }, T("反面")))));
		clear(metals);
		for (const k of Object.keys(METALS)) { const sw = h("i", { class: "coin-swatch" }); sw.style.background = "radial-gradient(circle at 35% 30%, " + METALS[k].c[0] + ", " + METALS[k].c[1] + " 55%, " + METALS[k].c[2] + ")"; metals.appendChild(opt(draft.metal === k, sw, METALS[k].name, function () { draft.metal = k; paint(); }, k)); }
		clear(heads);
		for (const k of Object.keys(SIGNS)) heads.appendChild(opt(!draft.head.pic && draft.head.sign === k, face("head", 0, { id: "diy", metal: draft.metal, head: { sign: k }, tail: draft.tail }), SIGNS[k].name, function () { draft.head = { sign: k }; shownSide = "head"; paint(); }, k));
		heads.appendChild(opt(!!draft.head.pic, draft.head.pic ? face("head", 0, draft) : icon("image"), T("上传图片"), function () { upHead.click(); }, "pic"));
		clear(tails);
		for (const k of Object.keys(PATS)) tails.appendChild(opt(!draft.tail.pic && draft.tail.sign === k, face("tail", 0, { id: "diy", metal: draft.metal, head: draft.head, tail: { sign: k } }), PATS[k].name, function () { draft.tail = { sign: k }; shownSide = "tail"; paint(); }, k));
		tails.appendChild(opt(!!draft.tail.pic, draft.tail.pic ? face("tail", 0, draft) : icon("image"), T("上传图片"), function () { upTail.click(); }, "pic"));
	}
	paint();
	App.sheet({ title: T("自己做一枚硬币"), sub: T("挑材质，再给正面和反面各选一个图案，或者上传自己的图片。图片只存在这台设备上。"), className: "sheet-tall sheet-coin-edit",
		body: [show, h("h3", { class: "sec-title", text: T("材质") }), metals, h("h3", { class: "sec-title", text: T("正面") }), heads, upHead, h("h3", { class: "sec-title", text: T("反面") }), tails, upTail],
		buttons: [{ label: T("取消"), kind: "plain", onClick: function (s) { s.close(); } }, { label: T("用这一枚"), kind: "primary", grow: true, act: "coin-use", onClick: function (s) {
			const kept = core.setCoin(draft);
			if (kept.id !== "diy" || JSON.stringify(kept) !== JSON.stringify(cleanOf(draft))) { App.toast(T("没有存下来：这台设备给这个网站的空间满了。"), 3200, "bad"); return; }
			s.close(); if (o.onDone) o.onDone();
		} }] });
}

App.coin = { COINS: COINS, METALS: METALS, SIGNS: SIGNS, PATS: PATS, resolve: resolve, face: face, solid: solid, nameOf: nameOf, view: view, picker: picker, editor: editor, viewing: function () { return !!viewer; }, close: function () { if (viewer && shutViewer) shutViewer(); } };
})();
