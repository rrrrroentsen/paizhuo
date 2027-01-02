// 牌桌 · colours: the looks this tool brings along, the one a player mixes from a background colour and an accent
// colour, and how every other colour of the interface follows from those two.
// The first half needs no page (Node can test it): colour arithmetic and the palette. The second half puts a palette
// on the page, keeps a copy for the next start (boot.js puts it on before anything is drawn) and brings the screens
// for choosing a look and mixing one.
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGTheme = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// ------------------------------------------------------------------ colour arithmetic (sRGB; contrast as in WCAG 2)
const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function parse(v) {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v == null ? "" : v).trim());
	if (!m) return null;
	let s = m[1].toLowerCase();
	if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
	return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function hex(c) { return "#" + c.map(function (v) { const n = clamp(Math.round(v), 0, 255); return (n < 16 ? "0" : "") + n.toString(16); }).join(""); }
function norm(v) { const c = parse(v); return c ? hex(c) : ""; }
function triple(c) { return c.map(function (v) { return clamp(Math.round(v), 0, 255); }).join(", "); }
function rgba(c, a) { return "rgba(" + triple(c) + ", " + a + ")"; }
function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function lum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function mix(a, b, t) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * t); }); }
function toHsl(c) {
	const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
	if (d === 0) return [0, 0, l];
	const s = d / (1 - Math.abs(2 * l - 1));
	let h = mx === r ? ((g - b) / d) % 6 : (mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
	h *= 60; if (h < 0) h += 360;
	return [h, clamp(s, 0, 1), l];
}
function fromHsl(h, s, l) {
	h = ((Number(h) % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
	const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
	const p = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
	return p.map(function (v) { return Math.round((v + m) * 255); });
}
// the same hue and saturation, lighter (dl > 0) or darker
function shade(c, dl) { const h = toHsl(c); return fromHsl(h[0], h[1], clamp(h[2] + dl, 0, 1)); }
// The colour between `pole` and `surface` that stands out from the surface by just the contrast asked for
// (the pole itself where even that does not reach it).
function atContrast(pole, surface, target) {
	if (contrast(pole, surface) <= target) return pole.slice();
	let lo = 0, hi = 1;                                   // lo: still enough contrast; hi: not enough
	for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2; if (contrast(mix(pole, surface, t), surface) >= target) lo = t; else hi = t; }
	return mix(pole, surface, lo);
}
// `colour` as it is where it already stands out from every one of the surfaces by `target`; otherwise made lighter
// (or darker) just far enough, keeping its hue and saturation. Where even white (or black) does not reach the
// target, what white (or black) reaches is asked for instead. `surfaces`: one colour or a list of them.
function tune(colour, surfaces, target, lighter) {
	const list = typeof surfaces[0] === "number" ? [surfaces] : surfaces;
	const least = function (c) { let m = Infinity; for (const x of list) m = Math.min(m, contrast(c, x)); return m; };
	const pole = lighter ? WHITE : BLACK, goal = Math.min(target, least(pole));
	if (least(colour) >= goal) return colour.slice();
	// from the white (or black) end back towards the colour: the last lightness that still stands out enough
	const h = toHsl(colour), end = lighter ? 1 : 0, N = 240;
	let best = pole.slice();
	for (let i = 1; i <= N; i++) {
		const c = fromHsl(h[0], h[1], end + (h[2] - end) * (i / N));
		if (least(c) >= goal) best = c; else break;
	}
	return best;
}

// ------------------------------------------------------------------ the looks
// "dark" is the look the tool began with: the stylesheet itself, nothing is changed for it.
const DARK = { bg: "#0d1412", acc: "#f0b84a" };
const LOOKS = [
	{ key: "auto", name: T("跟随系统"), note: T("手机用浅色模式时是「浅色」，用深色模式时是「深色」") },
	{ key: "light", name: T("浅色"), note: T("白底深字"), bg: "#ffffff", acc: "#f0b84a" },
	{ key: "sepia", name: T("米色"), note: T("偏暖的纸色，不那么亮"), bg: "#f3ead8", acc: "#eaa53a" },
	{ key: "gray", name: T("浅灰"), note: T("比白色暗一档"), bg: "#e4e7e5", acc: "#eaa53a" },
	{ key: "dark", name: T("深色"), note: T("原来的样子"), bg: DARK.bg, acc: DARK.acc, builtin: true },
	{ key: "black", name: T("纯黑"), note: T("黑底浅字"), bg: "#000000", acc: "#f0b84a" },
	{ key: "custom", name: T("自定义"), note: T("自己挑背景色和强调色") }
];
const MODES = LOOKS.map(function (l) { return l.key; });
function lookOf(key) { return LOOKS.find(function (l) { return l.key === key; }) || null; }
// what a stored choice comes to:  { key, name, bg, acc, builtin }    (systemDark matters for "auto" only)
function resolve(choice, systemDark) {
	const c = choice || {};
	let key = MODES.indexOf(c.mode) >= 0 ? c.mode : "dark";
	if (key === "auto") key = systemDark === false ? "light" : "dark";
	if (key === "custom") {
		const bg = norm(c.bg), acc = norm(c.acc);
		if (bg) return { key: "custom", name: T("自定义"), bg: bg, acc: acc || DARK.acc, builtin: false };
		key = "dark";
	}
	const l = lookOf(key);
	return { key: l.key, name: l.name, bg: l.bg, acc: l.acc, builtin: !!l.builtin };
}

// ------------------------------------------------------------------ the palette
// Fixed colours with a meaning of their own (they are fills; their text forms are worked out per look).
const TEAL = [88, 208, 180], RED = [238, 111, 98], GREEN = [108, 199, 121];
const LEVELS = [[227, 235, 231], [108, 199, 121], [182, 147, 245], [240, 184, 74], [255, 126, 172]];        // white, green, purple, gold, rainbow (its text and edges; the dot itself is drawn in all colours)
const CHIP = [16, 22, 20];                              // the dark chips and banners that stay dark in every look
// Everything the stylesheet takes from a look, worked out from the background colour and the accent colour.
//   -> { dark, scheme, color, vars: { "--bg": "#…", … }, info: { text, muted, faint, accText, accFill } }
function derive(spec) {
	const bg = parse(spec && spec.bg) || parse(DARK.bg), acc = parse(spec && spec.acc) || parse(DARK.acc);
	const dark = contrast(bg, WHITE) >= contrast(bg, BLACK);
	const pole = dark ? WHITE : BLACK;                 // what text is made of
	// Surfaces: bg, bg2, panel, panel2, panel3 - each a step closer to the text colour, as in the dark look.
	// On a middle tone that would cost the text its contrast, so there they step away from it.
	const steps = dark ? [0.023, 0.047, 0.08, 0.115] : [0.02, 0.04, 0.075, 0.11];
	const build = function (sign) { return steps.map(function (d) { return shade(bg, sign * d); }); };
	const roomOn = function (list) { let m = contrast(pole, bg); for (const x of list) m = Math.min(m, contrast(pole, x)); return m; };
	let dir = dark ? 1 : -1, s = build(dir);
	if (roomOn(s) < 7) { const other = build(-dir); if (roomOn(other) > roomOn(s)) { s = other; dir = -dir; } }
	const coach = dark ? shade(bg, dir * 0.1) : shade(bg, 0.04);          // the coach's card: among the panels of a dark look, the lightest thing of a light one
	const surfaces = [bg].concat(s, [coach]);
	let worst = bg;                                     // the surface on which text has it hardest
	for (const x of surfaces) if (contrast(pole, x) < contrast(pole, worst)) worst = x;
	const cmax = contrast(pole, worst);
	// Text tones: a share of the contrast that is to be had (the shares are those of the dark look), never less
	// than a floor - where the background leaves that much.
	const tone = function (part, floor) { return atContrast(pole, worst, Math.min(cmax, Math.max(Math.pow(cmax, part), floor))); };
	const text = tone(0.94, 7), soft = tone(0.88, 6.5), soft2 = tone(0.85, 6), soft3 = tone(0.82, 5.5), pile = tone(0.77, 4.5), muted = tone(0.65, 4.5), faint = tone(0.45, 3);
	const read = function (c, min) { return tune(c, surfaces, min == null ? 4.5 : min, dark); };       // a colour used as text on these surfaces
	// the accent: a fill, the text that stands on it, and its forms as text
	const inkDark = mix(BLACK, acc, 0.16);              // a dark ink with a breath of the accent in it, where that is dark enough
	const accInk = contrast(inkDark, acc) >= 4.5 && contrast(inkDark, acc) >= contrast(WHITE, acc) ? inkDark : (contrast(BLACK, acc) >= contrast(WHITE, acc) ? BLACK : WHITE);
	const accT = read(acc);
	const accHi = dark ? read(mix(acc, WHITE, 0.42)) : read(mix(acc, BLACK, 0.1), 5.5);
	const accHi2 = dark ? read(mix(acc, WHITE, 0.58)) : tune(mix(acc, BLACK, 0.1), surfaces.concat(surfaces.map(function (x) { return mix(x, acc, 0.17); })), 5.5, false);     // it stands on a wash of the accent
	const accD = tune(acc, CHIP, 4.5, true);
	const accEdge = contrast(acc, s[1]) < 1.35 ? rgba(pole, 0.35) : "transparent";
	const tealT = read(TEAL), greenT = read(GREEN), redT = dark ? read([255, 179, 170]) : read([200, 60, 46]);
	// the levels as text, and as edges and outlines; "white" turns grey for that, not green
	const lvBase = LEVELS.map(function (c, i) { return i === 0 && !dark ? [229, 232, 231] : c; });
	const lvT = lvBase.map(function (c) { return read(c); });
	const lvB = lvBase.map(function (c) { return tune(c, surfaces, dark ? 1.6 : 2.2, dark); });
	const vars = {
		"--bg": hex(bg), "--bg2": hex(s[0]), "--panel": hex(s[1]), "--panel2": hex(s[2]), "--panel3": hex(s[3]),
		"--line": rgba(pole, dark ? 0.09 : 0.1), "--line2": rgba(pole, dark ? 0.18 : 0.2),
		"--text": hex(text), "--muted": hex(muted), "--faint": hex(faint),
		"--strong": hex(pole), "--soft": hex(soft), "--soft2": hex(soft2), "--soft3": hex(soft3), "--pile": hex(pile),
		"--acc": hex(acc), "--acc-ink": hex(accInk), "--acc-t": hex(accT), "--acc-hi": hex(accHi), "--acc-hi2": hex(accHi2), "--acc-d": hex(accD), "--acc-edge": accEdge,
		"--teal-t": hex(tealT), "--red-t": hex(redT), "--green-t": hex(greenT),
		"--bgr": triple(bg), "--panelr": triple(s[1]), "--inkr": triple(pole), "--accr": triple(acc), "--veilr": triple(shade(bg, dark ? -0.02 : 0.02)),
		// the table: a glow in the middle of a dark look, a slightly deeper edge on a light one - never outside the surfaces' range
		"--table1": hex(dark ? shade(bg, dir * 0.075) : shade(bg, 0.03)), "--table2": hex(dark ? shade(bg, dir * 0.02) : bg), "--table3": hex(dark ? bg : shade(bg, dir > 0 ? 0.035 : -0.035)),
		"--boot1": hex(dark ? shade(bg, 0.05) : shade(bg, 0.03)),
		"--bar": rgba(BLACK, dark ? 0.18 : 0.04), "--bar2": rgba(BLACK, dark ? 0.28 : 0.065), "--bar3": rgba(BLACK, dark ? 0.3 : 0.07), "--bar4": rgba(BLACK, dark ? 0.25 : 0.055),
		"--slot-line": rgba(pole, dark ? 0.13 : 0.2), "--mat-slot-line": rgba(pole, dark ? 0.45 : 0.5),
		"--on-mat": hex(text), "--on-mat2": hex(soft), "--on-mat-sh": dark ? "0 1px 2px rgba(0, 0, 0, .9)" : "0 1px 2px rgba(255, 255, 255, .9)",
		"--knob": dark ? hex(soft) : "#ffffff", "--knob-sh": dark ? "none" : "0 1px 3px rgba(0, 0, 0, .35)",
		"--scrim": dark ? "rgba(4, 8, 7, .62)" : "rgba(12, 18, 16, .42)", "--coach-bg": hex(coach),
		"--st-bg": dark ? "transparent" : "rgba(10, 14, 12, .78)",
		// The surfaces by what they are for (2.1.0). A dark look: the page is the look's colour, a card lies lighter
		// on it. A light look: the look's colour is the card, and the page under it is a step deeper - white cards on
		// a pale page. What fills a control on a card, the hollow an input sits in and the knob that slides in it
		// are all taken from the surfaces above (the page of a light look lies between two of them), so every text
		// tone reads on them as it does there.
		"--page": hex(dark ? bg : shade(bg, dir * 0.055)), "--card": hex(dark ? s[1] : bg),
		"--fill": hex(s[2]), "--fill2": hex(s[3]), "--well": hex(dark ? s[0] : s[2]), "--thumb": hex(dark ? s[3] : bg),
		// shadows: deep on a dark look, a breath on a light one; the fine light line along the top of what is raised
		"--sh1": dark ? "0 1px 2px rgba(0, 0, 0, .32)" : "0 1px 2px rgba(20, 32, 27, .1)",
		"--sh2": dark ? "0 4px 14px rgba(0, 0, 0, .36)" : "0 4px 14px rgba(20, 32, 27, .1)",
		"--sh3": dark ? "0 18px 48px rgba(0, 0, 0, .55)" : "0 18px 48px rgba(20, 32, 27, .2)",
		"--card-sh": dark ? "0 2px 5px rgba(0, 0, 0, .5)" : "0 2px 5px rgba(20, 32, 27, .28)",
		"--hi": dark ? "rgba(255, 255, 255, .07)" : "rgba(255, 255, 255, .7)"
	};
	LEVELS.forEach(function (c, i) {
		vars["--lv" + (i + 1) + "t"] = hex(lvT[i]);
		vars["--lv" + (i + 1) + "b"] = hex(lvB[i]);
		vars["--lv" + (i + 1) + "r"] = triple(dark ? c : lvT[i]);
	});
	const round = function (v) { return Math.round(v * 100) / 100; };
	return { dark: dark, scheme: dark ? "dark" : "light", color: hex(bg), vars: vars,
		info: { text: round(contrast(text, worst)), muted: round(contrast(muted, worst)), faint: round(contrast(faint, worst)), accText: round(contrast(accT, worst)), accInk: round(contrast(accInk, acc)), accFill: round(contrast(acc, s[1])), room: round(cmax) } };
}
// the palette of a stored choice; the look the tool began with changes nothing
function palette(choice, systemDark) {
	const r = resolve(choice, systemDark);
	if (r.builtin) return { key: r.key, name: r.name, builtin: true, dark: true, scheme: "dark", color: "#101816", vars: {}, info: null };
	const p = derive(r);
	p.key = r.key; p.name = r.name; p.builtin = false;
	return p;
}
// the names of everything a look may set: boot.js and apply() clear these before putting a look on
const VARS = Object.keys(derive(DARK).vars);

// ------------------------------------------------------------------ in the page
function install(App) {
	const h = App.h, icon = App.icon, clear = App.clear;
	let core = null;
	const rootEl = document.documentElement;
	const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
	const systemDark = function () { return mq ? !!mq.matches : true; };        // a browser that cannot say counts as dark, the look the tool began with
	const choiceNow = function () { return core ? core.theme() : { mode: "dark", bg: "", acc: "" }; };
	let current = palette({ mode: "dark" }, true);

	// ---- putting a look on
	function put(p) {
		const st = rootEl.style;
		for (const k of VARS) st.removeProperty(k);
		for (const k of Object.keys(p.vars)) st.setProperty(k, p.vars[k]);
		st.colorScheme = p.builtin ? "" : p.scheme;
		rootEl.setAttribute("data-look", p.key);
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute("content", p.color);
	}
	// The copy boot.js puts on before anything is drawn. A device that keeps the look the tool began with has none.
	function remember(choice) {
		if (!core) return;
		const pack = function (p) { return { vars: p.vars, scheme: p.builtin ? "" : p.scheme, color: p.color }; };
		if (choice.mode !== "auto" && resolve(choice, true).builtin) { core.store.remove("look"); return; }
		core.store.set("look", { v: 1, auto: choice.mode === "auto", main: pack(palette(choice, true)), light: choice.mode === "auto" ? pack(palette(choice, false)) : null });
	}
	function apply() {
		const choice = choiceNow();
		current = palette(choice, systemDark());
		current.mode = choice.mode;
		put(current);
		remember(choice);
		return current;
	}
	if (mq) {
		const onSystem = function () { if (core && core.theme().mode === "auto") apply(); };
		if (mq.addEventListener) mq.addEventListener("change", onSystem);
		else if (mq.addListener) mq.addListener(onSystem);
	}

	// ---- a small picture of a look: the page, a panel with two lines of text, a button
	const scoped = function (el, vars) { for (const k of Object.keys(vars)) el.style.setProperty(k, vars[k]); return el; };
	const varsOf = function (spec) { return derive(spec).vars; };
	const face = function (vars) {
		return scoped(h("span", { class: "look-face" }, h("i", { class: "lf-panel" }, h("i", { class: "lf-t1" }), h("i", { class: "lf-t2" })), h("i", { class: "lf-btn" })), vars);
	};
	function thumb(key, choice, w, hh) {
		const box = h("span", { class: "mat-thumb look-thumb", style: { width: w + "px", height: hh + "px" } });
		if (key === "auto") { box.classList.add("look-split"); box.appendChild(face(varsOf(lookOf("light")))); box.appendChild(face(varsOf(DARK))); }
		else if (key === "custom") {
			const bg = norm(choice && choice.bg);
			if (bg) box.appendChild(face(varsOf({ bg: bg, acc: norm(choice.acc) || DARK.acc })));
			else { box.classList.add("look-none"); box.appendChild(icon("plus")); }
		} else box.appendChild(face(varsOf(lookOf(key))));
		return box;
	}
	const nameOf = function (choice) {
		const l = lookOf(choice.mode) || lookOf("dark");
		return l.key === "auto" ? T("{0}（现在是{1}）", l.name, resolve(choice, systemDark()).name) : l.name;
	};

	// ---- choosing a look
	App.lookPicker = function (o) {
		o = o || {};
		const body = h("div", { class: "look-pick" });
		const sheet = App.sheet({ title: T("配色"), sub: T("整个工具的底色和文字，对战画面也跟着变"), className: "sheet-look", body: body, onClose: function (why) { if (o.onClose) o.onClose(why); } });
		const pick = function (key) {
			const c = choiceNow();
			if (key === "custom" && !c.bg) { App.lookEdit({ onDone: fill }); return; }
			core.setTheme({ mode: key });
			apply(); fill();
		};
		function fill() {
			if (sheet.closed) return;
			clear(body);
			const c = choiceNow();
			const bodyW = Math.max(220, App.roomIn(sheet.body, Math.min(window.innerWidth, 680) - 32));
			const cols = bodyW < 420 ? 4 : 7;
			const tw = Math.floor((bodyW - (cols - 1) * 8) / cols), th = Math.round(tw * 1.2);
			const grid = h("div", { class: "mat-grid" });
			for (const l of LOOKS) {
				const on = c.mode === l.key;
				const b = h("button", { type: "button", class: "mat-tile look-tile" + (on ? " on" : ""), "data-look": l.key, "aria-pressed": on ? "true" : "false", style: { width: tw + "px" }, onclick: function () { pick(l.key); } },
					thumb(l.key, c, tw, th), h("span", { class: "mat-name", text: l.name }));
				if (on) b.appendChild(h("span", { class: "mat-check" }, icon("check")));
				grid.appendChild(b);
			}
			body.appendChild(grid);
			const l = lookOf(c.mode);
			body.appendChild(h("p", { class: "muted small look-note", text: T("{0}。", l.key === "auto" ? T("{0}。现在是「{1}」", l.note, resolve(c, systemDark()).name) : T("{0}：{1}", l.name, l.note)) }));
			body.appendChild(h("p", { class: "fine", text: T("卡牌自己的颜色不变。单独选过牌桌背景的，对战时照旧铺那张背景。") }));
			sheet.setButtons([
				{ label: c.bg ? T("调整自定义的颜色") : T("自己调一套"), kind: "plain", icon: "drop", onClick: function () { App.lookEdit({ onDone: fill }); } },
				{ label: T("完成"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }
			]);
		}
		fill();
		return sheet;
	};

	// ---- mixing one: a background colour and an accent colour; everything else follows
	const SWATCHES = {
		bg: ["#ffffff", "#f7f4ec", "#f3ead8", "#e9f2ec", "#e8eef6", "#e4e7e5", "#d3d8d5", "#2b2f33", "#1a2430", "#241b2b", "#0d1412", "#000000"],
		acc: ["#f0b84a", "#ff8a3d", "#ee6f62", "#e85d9a", "#a77bf3", "#5b8def", "#35b6d6", "#3fbf9a", "#6cc779", "#b8c23a"]
	};
	App.lookEdit = function (o) {
		o = o || {};
		const c0 = choiceNow(), r0 = resolve(c0, systemDark());
		const val = { bg: c0.bg || r0.bg, acc: c0.acc || r0.acc };
		const hsl = { bg: toHsl(parse(val.bg)), acc: toHsl(parse(val.acc)) };
		let target = "bg";
		const demo = h("div", { class: "look-demo" },
			h("div", { class: "ld-head" }, h("b", { text: T("牌桌") }), h("small", { text: T("这里是照这两个颜色配出来的样子") })),
			h("div", { class: "ld-panel" },
				h("b", { text: T("开一局") }),
				h("p", {}, T("正文是这个颜色，"), h("span", { class: "ld-muted", text: T("次要的字淡一些，") }), h("b", { class: "ld-hi", text: T("要紧的词") }), T("换成强调色。")),
				h("div", { class: "ld-row" }, h("span", { class: "btn btn-primary btn-sm", text: T("开始对战") }), h("span", { class: "btn btn-plain btn-sm", text: T("卡组") }), h("span", { class: "ld-link", text: T("规则速查") }))),
			h("div", { class: "ld-table" }, h("span", { class: "ld-card t-l" }), h("span", { class: "ld-card t-p" }), h("span", { class: "ld-slot" }), h("small", { text: T("牌桌") })));
		const seg = h("div", { class: "seg look-target", role: "radiogroup", "aria-label": T("调哪个颜色") });
		const swatches = h("div", { class: "look-swatches" });
		const ranges = {};
		const range = function (key, label, max) {
			const input = h("input", { type: "range", class: "range look-range look-range-" + key, min: "0", max: String(max), step: "1", "aria-label": label });
			const out = h("output", {});
			input.addEventListener("input", function () {
				const v = Number(input.value), t = hsl[target];
				if (key === "h") t[0] = v; else if (key === "s") t[1] = v / 100; else t[2] = v / 100;
				val[target] = hex(fromHsl(t[0], t[1], t[2]));
				show(key);
			});
			ranges[key] = { input: input, out: out };
			return h("label", { class: "mat-range" }, h("span", { text: label }), input, out);
		};
		const hexInput = h("input", { type: "text", class: "input look-hex", maxlength: "7", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": T("颜色的十六进制写法"), placeholder: "#rrggbb" });
		hexInput.addEventListener("input", function () {
			const c = parse(hexInput.value);
			if (!c || !/^#?[0-9a-f]{6}$/i.test(hexInput.value.trim())) return;
			take(hex(c), true);
		});
		const info = h("div", { class: "look-info" });
		const controls = h("div", { class: "mat-ctl" }, range("h", T("色相"), 360), range("s", T("鲜艳"), 100), range("l", T("明暗"), 100));
		const take = function (v, typed) {            // a colour from a swatch or typed in
			const c = parse(v), t = toHsl(c), was = hsl[target];
			hsl[target] = [t[1] === 0 ? was[0] : t[0], t[1], t[2]];          // a grey has no hue of its own: the slider stays where it was
			val[target] = hex(c);
			show(typed ? "hex" : "");
		};
		function show(from) {
			const p = derive(val);
			scoped(demo, p.vars);
			clear(seg);
			for (const k of ["bg", "acc"]) {
				seg.appendChild(h("button", { type: "button", class: "seg-item" + (target === k ? " on" : ""), role: "radio", "aria-checked": target === k ? "true" : "false", "data-target": k, onclick: function () { target = k; show(""); } },
					h("i", { class: "look-dot", style: { background: val[k] } }), k === "bg" ? T("背景色") : T("强调色")));
			}
			clear(swatches);
			for (const sw of SWATCHES[target]) swatches.appendChild(h("button", { type: "button", class: "look-swatch" + (val[target] === sw ? " on" : ""), "data-colour": sw, "aria-label": sw, style: { background: sw }, onclick: function () { take(sw, false); } }));
			const t = hsl[target];
			if (from !== "h") ranges.h.input.value = String(Math.round(t[0]));
			if (from !== "s") ranges.s.input.value = String(Math.round(t[1] * 100));
			if (from !== "l") ranges.l.input.value = String(Math.round(t[2] * 100));
			ranges.h.out.textContent = Math.round(t[0]) + "°"; ranges.s.out.textContent = Math.round(t[1] * 100) + "%"; ranges.l.out.textContent = Math.round(t[2] * 100) + "%";
			ranges.s.input.style.setProperty("--from", hex(fromHsl(t[0], 0, t[2]))); ranges.s.input.style.setProperty("--to", hex(fromHsl(t[0], 1, t[2])));
			ranges.l.input.style.setProperty("--mid", hex(fromHsl(t[0], t[1], 0.5)));
			if (from !== "hex") hexInput.value = val[target];
			clear(info);
			info.appendChild(h("p", { class: "muted small", text: T("{0}，文字和底色的对比度 {1} : 1（7 以上看着轻松）。", p.dark ? T("深底浅字") : T("浅底深字"), p.info.text) }));
			if (p.info.text < 7) info.appendChild(h("p", { class: "warn", text: T("这个背景色不深不浅，文字不够清楚。换得更浅或更深一些会好很多。") }));
			if (p.info.accFill < 1.35) info.appendChild(h("p", { class: "warn", text: T("强调色和背景太接近，按钮会加一圈细边，免得看不出来。") }));
		}
		const sheet = App.sheet({ title: T("自定义配色"), sub: T("挑背景色和强调色，其余的颜色自动配"), className: "sheet-tall sheet-look sheet-look-edit",
			body: [demo, info, seg, swatches, controls, h("label", { class: "look-hexrow" }, h("span", { text: T("写法") }), hexInput)],
			buttons: [
				{ label: T("取消"), kind: "ghost", onClick: function (s) { s.close("cancel"); } },
				{ label: T("用这套配色"), kind: "primary", grow: true, onClick: function (s) {
					core.setTheme({ mode: "custom", bg: val.bg, acc: val.acc });
					apply(); s.close("saved");
				} }
			],
			onClose: function (why) { if (o.onDone) o.onDone(why); } });
		show("");
		return sheet;
	};

	App.look = { LOOKS: LOOKS, apply: apply, now: function () { return current; }, thumb: thumb, nameOf: nameOf, systemDark: systemDark };
	App.initTheme = function (c) { core = c; apply(); };
}
if (typeof window !== "undefined" && window.App) install(window.App);

return { LOOKS: LOOKS, MODES: MODES, DARK: DARK, VARS: VARS, parse: parse, hex: hex, norm: norm, lum: lum, contrast: contrast, mix: mix, toHsl: toHsl, fromHsl: fromHsl, shade: shade,
	atContrast: atContrast, tune: tune, resolve: resolve, derive: derive, palette: palette, install: install };
});
