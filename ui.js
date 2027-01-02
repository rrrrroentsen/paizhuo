// 牌桌 · interface base: DOM helpers, cards, sheets, navigation, home / records / settings.
(function () {
"use strict";
const App = (window.App = window.App || {});
let core = null;

// ------------------------------------------------------------------ small DOM helpers
// Everything that is put on screen as text passes through shown(): a few cards are in the engine's data under their
// English names, and this is where those names (wherever the engine mentions them) come out in Chinese.
let shown = function (t) { return t; };
function h(tag, attrs) {
	const el = document.createElement(tag);
	if (attrs) {
		for (const k of Object.keys(attrs)) {
			const v = attrs[k];
			if (v == null || v === false) continue;
			if (k === "class") el.className = v;
			else if (k === "text") el.textContent = shown(String(v));
			else if (k === "raw") el.textContent = String(v);                    // text that must stay exactly as given
			else if (k === "style" && typeof v === "object") { for (const sk of Object.keys(v)) { if (sk.indexOf("--") === 0) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; } }      // (a name that begins with "--" is a variable for the stylesheet)
			else if (k === "dataset") Object.assign(el.dataset, v);
			else if (k.charCodeAt(0) === 111 && k.charCodeAt(1) === 110 && typeof v === "function") el.addEventListener(k.slice(2), v);
			else el.setAttribute(k, v === true ? "" : String(v));
		}
	}
	for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
	return el;
}
function append(el, kid) {
	if (kid == null || kid === false || kid === true) return;
	if (Array.isArray(kid)) { for (const k of kid) append(el, k); return; }
	el.appendChild(typeof kid === "object" ? kid : document.createTextNode(shown(String(kid))));
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
const NS = "http://www.w3.org/2000/svg";
const ICONS = {
	play: "M6 4.5v15l13-7.5z",
	pause: "M8 5v14M16 5v14",
	decks: "M5 6.5h10a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 15 20.5H5A1.5 1.5 0 0 1 3.5 19V8A1.5 1.5 0 0 1 5 6.5zM7.5 4h10A2.5 2.5 0 0 1 20 6.5V17",
	chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
	gear: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM4 12a8 8 0 0 1 .2-1.7L2.5 9l2-3.4 2 .8a8 8 0 0 1 2.9-1.7L9.8 2.5h4.4l.4 2.2a8 8 0 0 1 2.9 1.7l2-.8 2 3.4-1.7 1.3a8 8 0 0 1 0 3.4l1.7 1.3-2 3.4-2-.8a8 8 0 0 1-2.9 1.7l-.4 2.2H9.8l-.4-2.2a8 8 0 0 1-2.9-1.7l-2 .8-2-3.4 1.7-1.3A8 8 0 0 1 4 12z",
	back: "M15 5l-7 7 7 7",
	close: "M6 6l12 12M18 6L6 18",
	globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.3 9.5h17.4M3.3 14.5h17.4M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z",
	menu: "M4 7h16M4 12h16M4 17h16",
	log: "M5 5h14M5 10h14M5 15h9M5 20h6",
	check: "M5 12.5l4.5 4.5L19 7.5",
	plus: "M12 5v14M5 12h14",
	minus: "M5 12h14",
	search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20",
	eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
	star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
	swap: "M7 7h11l-3-3M17 17H6l3 3",
	flag: "M6 21V4m0 1h11l-2 4 2 4H6",
	home: "M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5V15h-5v5.5H5a1 1 0 0 1-1-1z",
	info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5",
	trash: "M5 7h14M9 7V4.5h6V7m-8 0l1 13h8l1-13",
	edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
	copy: "M9 9h10v11H9zM5 15V4h10",
	dice: "M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01",
	image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01",
	book: "M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2zM12 6.5v13",
	cap: "M2.5 9.5L12 5l9.5 4.5L12 14zM6.5 11.5V16c1.5 1.4 3.4 2 5.5 2s4-.6 5.5-2v-4.5M21.5 9.5v5",
	target: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z",
	drop: "M12 3.5s6 6.3 6 10.6a6 6 0 0 1-12 0c0-4.3 6-10.6 6-10.6zM9 14.5a3 3 0 0 0 3 3",
	undo: "M8.5 5.5L4 10l4.5 4.5M4 10h9.5a5.5 5.5 0 0 1 0 11H10",
	cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
	flip: "M4.5 9.5A8 8 0 0 1 19 8.5M19 4v4.5h-4.5M19.5 14.5A8 8 0 0 1 5 15.5M5 20v-4.5h4.5",
	phone: "M8.5 3.5h7A1.5 1.5 0 0 1 17 5v14a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19V5a1.5 1.5 0 0 1 1.5-1.5zM10.5 17.5h3",
	cup: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4",
	shield: "M12 3.5l7 2.5v5.5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z",
	lock: "M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v9.5h-13z",
};
function icon(name, cls) {
	const s = document.createElementNS(NS, "svg");
	s.setAttribute("viewBox", "0 0 24 24");
	s.setAttribute("class", "ic" + (cls ? " " + cls : ""));
	s.setAttribute("aria-hidden", "true");
	const p = document.createElementNS(NS, "path");
	p.setAttribute("d", ICONS[name] || "");
	s.appendChild(p);
	return s;
}
App.h = h; App.clear = clear; App.icon = icon;
// The tool's own mark: three cards held as a fan, the nearest one of brass. Drawn here; the same under every look.
function mark(cls) {
	const s = document.createElementNS(NS, "svg");
	s.setAttribute("viewBox", "0 0 48 48");
	s.setAttribute("class", "mark" + (cls ? " " + cls : ""));
	s.setAttribute("aria-hidden", "true");
	const card = function (deg, fill, edge) {
		const r = document.createElementNS(NS, "rect");
		r.setAttribute("x", "-9.5"); r.setAttribute("y", "-31"); r.setAttribute("width", "19"); r.setAttribute("height", "27"); r.setAttribute("rx", "3.4");
		r.setAttribute("transform", "translate(24 42) rotate(" + deg + ")");
		r.setAttribute("fill", fill); r.setAttribute("stroke", edge); r.setAttribute("stroke-width", "1.3");
		return r;
	};
	s.appendChild(card(-24, "#1f3a33", "#6f8a80"));
	s.appendChild(card(0, "#2a4b42", "#8ba59b"));
	s.appendChild(card(24, "#f0b84a", "#ffe2a6"));
	return s;
}
App.mark = mark;

// ------------------------------------------------------------------ game vocabulary
// a type: its name, the letter of its colour in the stylesheet, and what stands in its round symbol (one character:
// the name itself in Chinese, the letter the game uses for it in English)
const TYPES = { G: [T("草"), "g", T("草¦能量符号")], R: [T("火"), "r", T("火¦能量符号")], W: [T("水"), "w", T("水¦能量符号")], L: [T("雷"), "l", T("雷¦能量符号")], P: [T("超"), "p", T("超¦能量符号")], F: [T("斗"), "f", T("斗¦能量符号")],
	D: [T("恶"), "d", T("恶¦能量符号")], M: [T("钢"), "m", T("钢¦能量符号")], Y: [T("妖"), "y", T("妖¦能量符号")], N: [T("龙"), "n", T("龙¦能量符号")], C: [T("无"), "c", T("无¦能量符号")] };
const KIND_ZH = { Pokemon: T("宝可梦"), Item: T("物品"), Supporter: T("支援者"), Stadium: T("竞技场"), Tool: T("宝可梦道具"), "Basic Energy": T("基本能量"), "Special Energy": T("特殊能量") };
const STAGE_ZH = { Basic: T("基础"), "Stage 1": T("1阶进化"), "Stage 2": T("2阶进化"), VSTAR: "VSTAR", VMAX: "VMAX" };
const STATUS_ZH = { poisoned: T("毒"), burned: T("灼"), asleep: T("眠"), paralyzed: T("麻"), confused: T("乱") };
const STATUS_FULL = { poisoned: T("中毒"), burned: T("灼伤"), asleep: T("睡眠"), paralyzed: T("麻痹"), confused: T("混乱") };
App.TYPES = TYPES; App.KIND_ZH = KIND_ZH; App.STAGE_ZH = STAGE_ZH; App.STATUS_ZH = STATUS_ZH; App.STATUS_FULL = STATUS_FULL;

function energy(letter, cls) {
	const t = TYPES[letter];
	if (!t) return h("span", { class: "en en-x" + (cls ? " " + cls : ""), text: letter === "" ? "" : "?" });
	return h("span", { class: "en en-" + t[1] + (cls ? " " + cls : ""), title: T("{0}能量", t[0]), text: t[2] });
}
function cost(str, cls) {
	const box = h("span", { class: "cost" + (cls ? " " + cls : "") });
	const s = String(str || "");
	if (!s) { box.appendChild(h("span", { class: "en en-free", text: "0" })); return box; }
	for (const ch of s) box.appendChild(energy(ch));
	return box;
}
App.energy = energy; App.cost = cost;

function typeClass(c) {
	if (!c) return "t-none";
	const k = c.card_type;
	if (k === "Pokemon") return "t-" + ((TYPES[c.energy_type] || ["", "c"])[1]);
	if (k === "Basic Energy") return "t-" + ((TYPES[c.energy_provides] || ["", "c"])[1]) + " t-energy";
	if (k === "Special Energy") return "t-special t-energy";
	return "t-" + String(k).toLowerCase();
}
App.typeClass = typeClass;
function kindLine(c) {
	if (!c) return "";
	if (c.card_type === "Pokemon") {
		const parts = [STAGE_ZH[c.stage] || c.stage || ""];
		if (c.mechanic === "Radiant") parts.push(T("光辉"));
		if (c.evolves_from) parts.push(T("由 {0} 进化", c.evolves_from));
		return parts.filter(Boolean).join(" · ");
	}
	return (KIND_ZH[c.card_type] || c.card_type) + (c.mechanic === "ACE SPEC" ? " · ACE SPEC" : "");
}
App.kindLine = kindLine;
function rarityClass(r) {
	const k = core.rarityRank(r);
	return k >= 88 ? "rr-top" : (k >= 76 ? "rr-high" : (k >= 50 ? "rr-mid" : "rr-low"));
}
App.rarityClass = rarityClass;

// ------------------------------------------------------------------ cards
// Every card is drawn as text first; the picture goes on top when it arrives and simply disappears again if it
// cannot be loaded. In Chinese the picture comes from the public dataset. In another language the picture of that
// language's printing is asked for first, at the address cards-xx.json gives; if it does not come the Chinese
// picture is shown, and if that does not come either the text stays.
const imgCache = new Map();
const failedUrls = new Set();
// How the other language's pictures are asked for:
//   "cors"   the way the Chinese ones are, which lets this tool keep them on the device for offline use;
//   "plain"  merely shown (the browser keeps them as it sees fit) - where the other site does not allow the first
//            (found out on the first pictures; core.js keeps a note of it for a week, so that the next visits
//            begin this way);
//   "off"    not at all for the rest of this visit: several did not come and none ever has (no connection, or the
//            other site refuses), and every card would otherwise wait for an answer first.
const langPic = { mode: "plain", ok: 0, bad: 0 };                      // (which of the first two it begins with is set when the cards are there, in App.start)
const LANG_PIC_GIVE_UP = 4;
App.langPic = langPic;
// the pictures to try for a printing of a card, in order: [{ url, cors, lang }]
function picturesOf(view, size) {
	const out = [];
	if (!view || !view.print || !core.prefs().images) return out;
	if (core.langPics() && langPic.mode !== "off") {
		const lp = core.langPrint(view.uid, view.print);
		const url = lp ? (size === "l" || size === "i" ? lp.large : lp.small) : "";
		if (url && !failedUrls.has(url)) out.push({ url: url, cors: langPic.mode === "cors", lang: true });
	}
	const zh = core.imageUrl(view.print);
	if (zh && !failedUrls.has(zh)) out.push({ url: zh, cors: true, lang: false });
	return out;
}
App.picturesOf = picturesOf;
function imgFor(key, list) {
	const id = list.map(function (x) { return x.url; }).join(" ");
	let img = imgCache.get(key);
	if (!img || img.dataset.src !== id) {
		img = h("img", { class: "card-img", alt: "", draggable: "false", decoding: "async", referrerpolicy: "no-referrer" });
		img.dataset.src = id;
		const todo = list.slice();
		let now = null;
		const next = function () {
			now = todo.shift() || null;
			if (!now) { img.remove(); return; }
			if (now.cors) img.crossOrigin = "anonymous"; else img.removeAttribute("crossorigin");
			img.dataset.from = now.lang ? "lang" : "zh";
			img.src = now.url;
		};
		img.addEventListener("error", function () {
			if (!now) return;
			// perhaps the other site only does not allow its picture to be kept: ask once more, plainly
			if (now.lang && now.cors) { todo.unshift({ url: now.url, cors: false, lang: true, again: true }); next(); return; }
			failedUrls.add(now.url);
			if (now.lang && ++langPic.bad >= LANG_PIC_GIVE_UP && !langPic.ok) langPic.mode = "off";
			next();
		});
		img.addEventListener("load", function () {
			if (now && now.lang) { langPic.ok++; langPic.bad = 0; if (now.again && langPic.mode === "cors") { langPic.mode = "plain"; core.noteLangPicPlain(); } }
			img.classList.add("ok");
		});
		next();
		imgCache.set(key, img);
		if (imgCache.size > 900) { const first = imgCache.keys().next().value; imgCache.delete(first); }
	}
	return img;
}
// The mark of a rarity as it is shown: the letters the cards carry (C, RR, SAR ...) are the same everywhere; only the
// Chinese lists' own word for a card that carries none is a word.
function rarityText(r) { r = String(r || ""); return r.indexOf(Z("无标记")) >= 0 ? r.replace(Z("无标记"), T("无标记")) : r; }
App.rarityText = rarityText;
// What a printing is shown as: the mark of its rarity, where it is from, and what has to be said about it.
//   { rarity, where, zh, note, lp }
// In Chinese (and where the Chinese pictures are kept) that is the Chinese printing itself. In another language it
// is the printing of that language which stands for it (lp): the one with the same picture, or - note says so -
// the card's regular printing over there, whose rarity mark is then that of a Chinese printing with that picture.
// zh: "where" is Chinese text although the language is another one (there is no printing of that language).
function printShown(uid, ref) {
	const all = core.printsOf(uid);
	const p = ref ? all.find(function (x) { return x[0] === ref[0] && x[1] === ref[1]; }) : null;
	if (!p) return null;
	const pi = core.printInfo(p);
	const lp = core.langPics() ? core.langPrint(uid, ref) : null;
	if (!lp) return { rarity: pi.rarity, where: pi.collection + (pi.number ? " · " + pi.number : ""), zh: core.cardLang !== "zh", note: "", lp: null };
	let rarity = pi.rarity;
	if (!lp.same) { const q = lp.like ? all.find(function (x) { return x[0] === lp.like[0] && x[1] === lp.like[1]; }) : null; rarity = q ? (q[3] || "") : ""; }
	return { rarity: rarity, where: lp.name + (lp.number ? " · " + lp.number : ""), zh: false, lp: lp,
		note: lp.same ? "" : T("这个版本在这种语言里没有同一张图的印刷，这里显示的是这张卡在这种语言里的普通版本。") };
}
App.printShown = printShown;
// the line under a card's text that says which printing it is
function printLine(uid, ref) {
	const s = printShown(uid, ref);
	if (!s) return null;
	const where = h("span", { class: "print-where", raw: s.where });
	if (s.zh) where.lang = "zh-CN";
	const line = h("div", { class: "print-line" }, s.rarity || !s.lp ? h("span", { class: "rar " + rarityClass(s.rarity), text: rarityText(s.rarity) || "—" }) : null, where);
	return s.note ? [line, h("p", { class: "muted small print-note", text: s.note })] : line;
}
App.printLine = printLine;
App.dropImages = function () { imgCache.clear(); };

// A piece of a card's own words that is still Chinese on screen although the language is another one (a card that has
// no version in that language: its name may be known from other cards, the rest stays as it is) is marked as Chinese.
function zhMark(el, raw) {
	if (core.cardLang !== "zh" && typeof raw === "string" && /[\u3400-\u9fff]/.test(raw) && core.zhText(raw) === raw) el.lang = "zh-CN";
	return el;
}
function face(c, size, plain) {
	const f = h("div", { class: "face" });
	const own = plain ? zhMark : function (el) { return el; };          // plain: the card is shown in Chinese although the language is another one
	if (!c) { f.appendChild(h("div", { class: "face-name", text: T("？") })); return f; }
	const isPk = c.card_type === "Pokemon";
	const top = h("div", { class: "face-top" }, own(h("span", { class: "face-name", text: c.name }), c.name));
	if (isPk) top.appendChild(h("span", { class: "face-hp", text: String(c.hp || "") }));
	f.appendChild(top);
	if (size === "s" || size === "b" || size === "xs") {
		f.appendChild(h("div", { class: "face-kind", text: isPk ? (STAGE_ZH[c.stage] || "") + (c.mechanic && c.mechanic !== "Radiant" && c.name.indexOf(c.mechanic) < 0 ? " " + c.mechanic : "") : (KIND_ZH[c.card_type] || "") }));
		return f;
	}
	f.appendChild(h("div", { class: "face-kind", text: kindLine(c) }));
	const body = h("div", { class: "face-body" });
	if (isPk) {
		for (const ab of c.abilities || []) body.appendChild(h("div", { class: "face-ab" }, h("b", { text: T("特性") }), " ", own(h("span", { text: ab.name }), ab.name)));
		for (const at of c.attacks || []) {
			body.appendChild(h("div", { class: "face-at" }, cost(at.cost, "sm"), own(h("span", { class: "face-at-name", text: at.name }), at.name), h("span", { class: "face-at-dmg", text: at.damage || "" })));
		}
	} else {
		const text = String(c.description || "").replace(/\s+/g, " ").trim();
		if (text) body.appendChild(own(h("div", { class: "face-text", text: text }), text));
		else if (c.energy_provides) { body.className = "face-body face-big"; body.appendChild(energy(String(c.energy_provides).charAt(0))); }     // basic energy: just its symbol
	}
	if (body.firstChild) f.appendChild(body);
	return f;
}

// A picture that another place of the page holds, shown a second time without being asked for again (2.1.0: a
// deck's fan above the list of its cards): a drawing of that picture, made when it has come - and made again when
// it comes from somewhere else after all. Until then, and if it never comes, the card's written face shows.
function mirrorOf(img) {
	const cv = h("canvas", { class: "card-mirror", "aria-hidden": "true" });
	const paint = function () {
		if (!img.naturalWidth || !img.naturalHeight) return;
		const w = Math.min(img.naturalWidth, 420), hh = Math.round(w * img.naturalHeight / img.naturalWidth);
		cv.width = w; cv.height = hh;
		try { cv.getContext("2d").drawImage(img, 0, 0, w, hh); cv.classList.add("ok"); } catch (e) { cv.classList.remove("ok"); }
	};
	if (img.complete) paint();
	img.addEventListener("load", paint);
	return cv;
}
// view: { uid, print: [collection, index] | null, id?: instance id }
// opts: { size: "s" | "m" | "l", key?, noImg?, badge?,
//         mirror?: the key under which another place of the same page holds this card's picture - this one then shows
//                  a drawing of that picture instead of asking for its own,
//         shared?: a key under which this card's picture is held for several pages (a deck's fan on the home page,
//                  in the list of decks, and the deck's own page: the picture that one of them has asked for is the
//                  picture of all of them - only one of them is on screen at a time) }
function cardEl(view, opts) {
	opts = opts || {};
	const size = opts.size || "m";
	const c = view && view.uid ? core.card(view.uid) : null;
	const el = h("div", { class: "card card-" + size + " " + typeClass(c) });
	el.appendChild(face(c, size, !!c && !core.hasLang(view.uid)));        // (a card that has no version in the language in use: its words are Chinese)
	if (c && !opts.noImg && view.print) {
		const list = picturesOf(view, size);
		// (a small picture is the same picture at every small size: what is shared or drawn from is kept as "m")
		if (list.length && opts.mirror) el.appendChild(mirrorOf(imgFor(opts.mirror + ":" + view.uid + ":m", list)));
		else if (list.length && opts.shared) el.appendChild(imgFor(opts.shared + ":" + view.uid + ":m", list));
		else if (list.length) el.appendChild(imgFor((opts.key || "c") + ":" + (view.id != null ? view.id : view.uid) + ":" + size, list));
	}
	if (opts.badge && view.print) {
		const shownAs = printShown(view.uid, view.print);
		if (shownAs && shownAs.rarity && core.rarityRank(shownAs.rarity) >= 76) el.appendChild(h("span", { class: "rar " + rarityClass(shownAs.rarity), text: rarityText(shownAs.rarity) }));
	}
	return el;
}
function cardBack(size, extra) { return h("div", { class: "card card-" + (size || "s") + " card-back" + (extra ? " " + extra : "") }, h("i")); }
App.cardEl = cardEl; App.cardBack = cardBack;
// Animations are on unless the device asks for less motion; a choice made in the settings decides either way.
// (A browser that cannot animate elements from a script gets none: they would only be pauses.)
App.animOn = function () {
	if (typeof document.documentElement.animate !== "function") return false;
	const v = core.prefs().anim;
	if (typeof v === "boolean") return v;
	return !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
};

// full description of a card as elements (used in every detail view)
function cardText(uid) {
	const c = core.card(uid);
	const box = h("div", { class: "ctext " + typeClass(c) });
	if (!c) { box.appendChild(h("p", { text: T("没有这张卡的数据") })); return box; }
	const isPk = c.card_type === "Pokemon";
	const own = core.hasLang(uid) ? function (el) { return el; } : zhMark;          // (see zhMark)
	const head = h("div", { class: "ctext-head" }, own(h("h3", { text: c.name }), c.name));
	if (isPk) head.appendChild(h("span", { class: "ctext-hp" }, "HP ", h("b", { text: String(c.hp) }), energy(c.energy_type, "sm")));
	box.appendChild(head);
	// (in Chinese the English name stands beside the kind; a card shown in another language has its name there already)
	box.appendChild(h("div", { class: "ctext-kind" }, kindLine(c), c.name_en && core.cardLang === "zh" ? h("span", { class: "en-name", raw: "　" + c.name_en }) : null));
	if (isPk) {
		for (const ab of c.abilities || []) {
			box.appendChild(h("div", { class: "ctext-block" }, h("div", { class: "ctext-row" }, h("span", { class: "tag tag-ab", text: T("特性") }), own(h("b", { text: ab.name }), ab.name)), own(h("p", { text: ab.text || "" }), ab.text || "")));
		}
		for (const at of c.attacks || []) {
			box.appendChild(h("div", { class: "ctext-block" }, h("div", { class: "ctext-row" }, cost(at.cost), own(h("b", { text: at.name }), at.name), at.is_vstar_power ? h("span", { class: "tag", text: T("VSTAR力量") }) : null, h("span", { class: "ctext-dmg", text: at.damage || "" })), at.text ? own(h("p", { text: at.text }), at.text) : null));
		}
		const foot = h("div", { class: "ctext-foot" });
		foot.appendChild(h("span", null, T("弱点 "), c.weakness_energy ? [energy(c.weakness_energy, "sm"), " " + (c.weakness_value || "")] : "—"));
		foot.appendChild(h("span", null, T("抗性 "), c.resistance_energy ? [energy(c.resistance_energy, "sm"), " " + (c.resistance_value || "")] : "—"));
		const rc = Number(c.retreat_cost) || 0;
		foot.appendChild(h("span", null, T("撤退 "), rc ? cost("C".repeat(rc), "sm") : "0"));
		box.appendChild(foot);
		if (c.mechanic === "ex" || c.mechanic === "V") box.appendChild(h("p", { class: "ctext-rule", text: T("宝可梦{0}规则：昏厥时，对手拿取2张奖赏卡。", c.mechanic) }));
	} else {
		for (const para of String(c.description || "").split(/\n\s*\n/)) if (para.trim()) box.appendChild(own(h("p", { class: "ctext-desc", text: para.trim() }), para.trim()));
		if (c.card_type === "Supporter") box.appendChild(h("p", { class: "ctext-rule", text: T("支援者：自己的回合只能使用1张。") }));
		if (c.mechanic === "ACE SPEC") box.appendChild(h("p", { class: "ctext-rule", text: T("ACE SPEC：卡组里只能放1张。") }));
	}
	if (!core.hasLang(uid)) box.appendChild(h("p", { class: "muted small lang-note", text: T("这张卡没有这种语言的版本，照旧显示中文。") }));
	return box;
}
App.cardText = cardText;

// The big card of a detail view is a button: it takes the card out on its own, to be turned over in the hand
// (inspect.js). Where no big card is shown (pictures are off) a small button does the same.
function bigCard(view, card) {
	if (!App.inspect) return card;
	const c = core.card(view.uid), v = { uid: view.uid, print: view.print || null };
	return h("button", { type: "button", class: "big-card", "data-act": "inspect", "aria-label": T("立体检视：{0}", c ? c.name : T("卡牌")), onclick: function () { App.inspect.open(v); } }, card, h("span", { class: "big-hint" }, icon("cube"), T("立体检视")));
}
function inspectButton(view) {
	if (!App.inspect) return null;
	const v = { uid: view.uid, print: view.print || null };
	return h("button", { type: "button", class: "btn btn-ghost btn-sm insp-open", "data-act": "inspect", onclick: function () { App.inspect.open(v); } }, icon("cube"), T("立体检视"));
}
App.bigCard = bigCard; App.inspectButton = inspectButton;

// What a card's detail view holds: { title, body }. extra: elements shown under the text (attached cards, buttons ...)
App.cardDetail = function (view, extra) {
	const c = core.card(view.uid);
	// with pictures off the big card would only repeat the text below it
	const showBig = core.prefs().images && view.print && picturesOf(view, "l").length;
	const big = showBig ? bigCard(view, cardEl(view, { size: "l", key: "detail" })) : null;
	const info = h("div", { class: "detail-info" }, cardText(view.uid));
	if (view.print) append(info, printLine(view.uid, view.print));
	if (c && core.cardStatus(view.uid) === "unimplemented") info.appendChild(h("p", { class: "warn", text: T("这张卡的效果在规则引擎里还没有实现，对战时只会按白板处理。") }));
	const autoNote = App.autoNote(view.uid);
	if (autoNote) info.appendChild(h("p", { class: "muted small auto-note", text: autoNote }));
	if (!big && c) append(info, inspectButton(view));
	if (extra) append(info, extra);
	return { title: c ? c.name : T("卡牌"), body: h("div", { class: "detail" + (big ? "" : " detail-text") }, big ? h("div", { class: "detail-card" }, big) : null, info) };
};
// A card detail overlay.
App.showCard = function (view, extra) {
	const d = App.cardDetail(view, extra);
	return App.sheet({ title: d.title, className: "sheet-detail", body: d.body });
};

// ------------------------------------------------------------------ sheets (bottom sheet on phones, dialog on wide screens)
const layer = document.getElementById("layer");
const openSheets = [];
// The room inside an element: its width without its own padding. What a script lays out in a sheet (rows of
// small pictures that must come out even) measures by this, so it fits whatever the stylesheet gives the sheet.
App.roomIn = function (el, fallback) {
	const w = el ? el.clientWidth : 0;
	if (!w) return fallback;
	const cs = getComputedStyle(el);
	return w - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
};
App.sheet = function (o) {
	// a sheet that has to be answered (a choice in the match, its result) is not left waiting behind a card that is being looked at
	if (o.modal && App.inspect) App.inspect.close(true);
	const wrap = h("div", { class: "sheet-wrap" + (o.className ? " " + o.className : "") + (o.wide ? " wide" : "") });
	const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true" });
	const ctl = { el: wrap, sheet, closed: false, min: false };
	const head = h("div", { class: "sheet-head" });
	const titleBox = h("div", { class: "sheet-title" }, h("h2", { text: o.title || "" }), o.sub ? h("p", { text: o.sub }) : null);
	head.appendChild(titleBox);
	if (o.peek) head.appendChild(h("button", { type: "button", class: "btn btn-ghost btn-sm btn-peek", "aria-label": T("看牌桌"), onclick: function () { ctl.minimize(true); } }, icon("eye"), h("span", { text: T("看牌桌") })));
	const closable = o.closable !== false;
	if (closable) head.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": T("关闭"), onclick: function () { ctl.close("x"); } }, icon("close")));
	sheet.appendChild(head);
	const body = h("div", { class: "sheet-body" });
	append(body, o.body);
	sheet.appendChild(body);
	const foot = h("div", { class: "sheet-foot" });
	sheet.appendChild(foot);
	ctl.body = body; ctl.foot = foot; ctl.titleBox = titleBox;
	ctl.setButtons = function (buttons) {
		clear(foot);
		foot.hidden = !buttons || !buttons.length;
		for (const b of buttons || []) {
			// (aria: what a button that shows only an icon is called; act: a name other code finds it by)
			const btn = h("button", { type: "button", class: "btn " + (b.kind ? "btn-" + b.kind : "btn-plain") + (b.cls ? " " + b.cls : ""), disabled: b.disabled ? true : null, "aria-label": b.aria || null, "data-act": b.act || null,
				onclick: function () { if (b.onClick) b.onClick(ctl); } }, b.icon ? icon(b.icon, b.iconCls) : null, b.label || null);
			if (b.grow) btn.classList.add("grow");
			foot.appendChild(btn);
		}
	};
	ctl.setButtons(o.buttons);
	ctl.setTitle = function (t, s) { clear(titleBox); titleBox.appendChild(h("h2", { text: t || "" })); if (s) titleBox.appendChild(h("p", { text: s })); };
	wrap.appendChild(h("div", { class: "sheet-shade", onclick: function () { if (closable && !o.modal) ctl.close("shade"); } }));
	wrap.appendChild(sheet);
	const pill = h("button", { type: "button", class: "sheet-pill", onclick: function () { ctl.minimize(false); } }, icon("back", "up"), o.pillLabel || T("回到选择"));
	wrap.appendChild(pill);
	ctl.minimize = function (on) { ctl.min = !!on; wrap.classList.toggle("min", ctl.min); if (o.onMinimize) o.onMinimize(ctl.min); };
	ctl.close = function (why) {
		if (ctl.closed) return;
		ctl.closed = true;
		const i = openSheets.indexOf(ctl);
		if (i >= 0) openSheets.splice(i, 1);
		lockPage();
		wrap.classList.add("out");
		setTimeout(function () { wrap.remove(); }, 180);
		if (o.onClose) o.onClose(why);
	};
	ctl.closable = closable;
	layer.appendChild(wrap);
	openSheets.push(ctl);
	lockPage();
	requestAnimationFrame(function () { wrap.classList.add("in"); });
	return ctl;
};
// The page behind a sheet - or behind a card or a coin that is turned in the hand - does not scroll. Where the window
// keeps room for a scroll bar at its side (a desktop), that room is given up meanwhile, so that what covers the page
// covers all of it, and the page gets the same room as padding: nothing on it moves.
let covers = 0;
function lockPage() {
	const de = document.documentElement, on = openSheets.length > 0 || covers > 0;
	// (the room at the side: the window's width less the page's - nothing else tells it while the room is kept empty)
	if (on && !de.classList.contains("sheet-open")) { const room = window.innerWidth - document.body.getBoundingClientRect().width; document.body.style.setProperty("--sbw", (room >= 1 && room <= 40 ? Math.round(room * 100) / 100 : 0) + "px"); }      // (on the body: the root carries the colours of the look and nothing else)
	de.classList.toggle("sheet-open", on);
}
App.cover = function (on) { covers = Math.max(0, covers + (on ? 1 : -1)); lockPage(); };
App.closeAllSheets = function () { if (App.inspect) App.inspect.close(true); if (App.coin && App.coin.close) App.coin.close(); for (const s of openSheets.slice()) s.close("all"); };
document.addEventListener("keydown", function (e) {
	if (!openSheets.length) return;
	const top = openSheets[openSheets.length - 1];
	if (top.min) return;
	if (e.key === "Tab") {
		// (2.1.0) the keys stay in the sheet that is open: Tab goes round inside it and never to the page behind it.
		// (A card or a coin that is turned in the hand over the sheet has keys of its own.)
		if (top.el.nextElementSibling && !top.el.nextElementSibling.classList.contains("out")) return;
		const all = Array.from(top.sheet.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (x) { return x.offsetParent !== null; });
		if (!all.length) { e.preventDefault(); return; }
		const first = all[0], last = all[all.length - 1], at = document.activeElement, inside = !!at && top.sheet.contains(at);
		if (!inside) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
		else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
		else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
		return;
	}
	if (e.key !== "Escape") return;
	if (top.closable) top.close("esc");
});
App.confirm = function (text, okLabel, danger, title) {
	return new Promise(function (resolve) {
		let answered = false;
		App.sheet({
			title: title || T("确认"), className: "sheet-confirm", body: h("p", { class: "confirm-text", text: text }),
			buttons: [
				{ label: T("取消"), kind: "plain", onClick: function (s) { answered = true; s.close(); resolve(false); } },
				{ label: okLabel || T("确定"), kind: danger ? "danger" : "primary", grow: true, onClick: function (s) { answered = true; s.close(); resolve(true); } },
			],
			onClose: function () { if (!answered) resolve(false); },
		});
	});
};
const toasts = document.getElementById("toasts");
// the notes that have had their say are taken away - not one that waits for a tap (the offer of a new version)
App.clearToasts = function () { for (const t of Array.from(toasts.children)) if (!t.dataset.keep) t.remove(); };
App.toast = function (text, ms, kind, pic) {
	if (App.toastPlace) App.toastPlace();                                   // (at the table a note has a place of its own: battle.js)
	// (2.1.0: a small picture may stand before the words - the coin as it fell)
	// (... or several: the coins of one run of flips)
	const t = pic ? h("div", { class: "toast toast-pic" + (kind ? " toast-" + kind : "") }, (Array.isArray(pic) ? pic : [pic]).map(function (one) { return h("span", { class: "toast-art", "aria-hidden": "true" }, one); }), h("span", { text: text }))
		: h("div", { class: "toast" + (kind ? " toast-" + kind : ""), text: text });
	// At the table a note lies on the strip between the two sides, which has room for one line: the newest takes the
	// place of the one before it, so that no pile of notes ever lies on the Pokémon. (What a note said is in the record.)
	const de = document.documentElement;
	// (the offer of a new version - data-keep - stays; it then lies beside the new note on the strip, not over it)
	if (de.classList.contains("at-table") && !de.classList.contains("sheet-open")) App.clearToasts();
	toasts.appendChild(t);
	while (toasts.children.length > 3) toasts.firstChild.remove();
	requestAnimationFrame(function () { t.classList.add("in"); });
	setTimeout(function () { t.classList.remove("in"); setTimeout(function () { t.remove(); }, 250); }, ms || 2200);
	return t;
};

// ------------------------------------------------------------------ navigation
const root = document.getElementById("app");
const TABS = [["home", T("对战"), "play"], ["decks", T("卡组¦页面名"), "decks"], ["records", T("战绩"), "chart"], ["settings", T("设置"), "gear"]];
App.views = {};
let currentView = "";
function parseHash() {
	const raw = (location.hash || "#/").replace(/^#\/?/, "");
	const parts = raw.split("/").filter(Boolean).map(decodeURIComponent);
	return { name: parts[0] || "home", args: parts.slice(1) };
}
App.go = function (path, replace) {
	const target = "#/" + path;
	if (location.hash === target) { render(); return; }
	if (replace) { history.replaceState(null, "", target); render(); } else location.hash = target;
};
App.back = function (fallback) { if (history.length > 1) history.back(); else App.go(fallback || ""); };
// What the settings say about how the interface moves and what it is made of is put on the page itself: the
// stylesheet does the rest (data-calm: hardly any motion; data-solid: nothing see-through).
App.applyFeel = function () {
	const p = core.prefs(), el = document.documentElement;
	if (p.calm === true) el.setAttribute("data-calm", ""); else el.removeAttribute("data-calm");
	if (p.solid === true) el.setAttribute("data-solid", ""); else el.removeAttribute("data-solid");
};
function render() {
	const r = parseHash();
	App.applyFeel();
	let name = App.views[r.name] ? r.name : "home";
	if (name === "battle" && !App.battleActive()) name = "home";
	App.closeAllSheets();
	if (currentView === "battle" && name !== "battle" && App.battleLeave) App.battleLeave();
	currentView = name;
	clear(root);
	root.className = "app view-" + name;
	document.documentElement.classList.toggle("at-table", name === "battle");      // (the table fills the window: no room is kept for a scroll bar)
	const view = App.views[name](r.args);
	if (name !== "battle") {
		// the way between the pages: a bar at the foot of a narrow screen; on a wide one a side panel, which also
		// has the tool's name and the ways into what the home page leads to (the stylesheet shows what fits)
		const nav = h("nav", { class: "nav" });
		const tabName = name === "deck" || name === "edit" ? "decks" : (name === "setup" || name === "gym" || name === "cup" ? "home" : (name === "puzzles" ? "records" : name));
		nav.appendChild(h("a", { class: "nav-brand", href: "#/", "aria-hidden": "true", tabindex: "-1" }, App.mark(), h("span", { text: T("牌桌") })));
		for (const t of TABS) nav.appendChild(h("a", { class: "nav-item" + (t[0] === tabName ? " on" : ""), href: "#/" + (t[0] === "home" ? "" : t[0]), "aria-current": t[0] === tabName ? "page" : null }, icon(t[2]), h("span", { text: t[1] })));
		const more = h("div", { class: "nav-more" });
		const sub = function (view, label, ic, note) { more.appendChild(h("a", { class: "nav-sub" + (name === view ? " on" : ""), href: "#/" + view }, icon(ic), h("span", { text: label }), note ? h("small", { text: note }) : null)); };
		sub("gym", T("道馆挑战"), "shield", core.gymBadges ? core.gymBadges() + " / 8" : "");
		sub("cup", T("模拟比赛"), "cup", "");
		sub("puzzles", T("错题本"), "target", core.puzzles && core.puzzles().length ? String(core.puzzles().length) : "");
		nav.appendChild(more);
		root.appendChild(nav);
	}
	root.appendChild(view);
	window.scrollTo(0, 0);
}
App.render = render;
window.addEventListener("hashchange", render);

function page(title, opts) {
	opts = opts || {};
	const main = h("main", { class: "page" + (opts.className ? " " + opts.className : "") });
	const head = h("header", { class: "page-head" + (opts.back ? " has-back" : "") });
	if (opts.back) head.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": T("返回"), onclick: function () { if (typeof opts.back === "function") opts.back(); else App.go(opts.back === true ? "" : opts.back); } }, icon("back")));
	const h1 = h("h1", { text: title });
	if (/\s/.test(String(title))) h1.className = "spaced";           // (a name of several words is broken between them, see the stylesheet)
	head.appendChild(h("div", { class: "page-title" }, h1, opts.sub ? h("p", { text: opts.sub }) : null));
	if (opts.actions) append(head, opts.actions);
	main.appendChild(head);
	const body = h("div", { class: "page-body" });
	main.appendChild(body);
	main.body = body;
	return main;
}
App.page = page;

// ------------------------------------------------------------------ shared pieces
function deckName(id) { const d = core.deckJson(id); return d ? (d.deck_name || T("卡组 {0}", id)) : T("（已删除的卡组）"); }
App.deckName = deckName;
function fmtDate(t) {
	const d = new Date(t);
	const p = (n) => String(n).padStart(2, "0");
	return T("{0}月{1}日 {2}:{3}", d.getMonth() + 1, d.getDate(), p(d.getHours()), p(d.getMinutes()));
}
App.fmtDate = fmtDate;
const PILOT_ZH = { tuned: T("专属打法"), archetype: T("同系打法"), general: T("通用打法"), generic: T("通用打法") };
App.pilotLabel = function (deckId) { return PILOT_ZH[core.aiPilotKind(deckId)] || T("通用打法"); };

// what to say about a card that was added from the official card list rather than implemented by the engine's authors
App.autoNote = function (uid) {
	const k = core.autoKind(uid);
	if (k === "written") return T("补录卡：开源项目没有做这张卡，它的效果是这个工具照卡面文字写的，写完逐条在牌桌上对着卡面试过。要是发现和卡面写的不一样，以卡面为准。");
	if (k === "wired") return T("补录卡：招式效果是照着规则引擎里文字相同的卡接上的（只换了数字）。要是发现和卡面写的不一样，以卡面为准。");
	if (k === "plain") return T("补录卡：招式没有附带效果，按卡面的数值结算。");
	if (k === "trainer") return T("补录卡：开源项目没有做这张卡，效果是这个工具照卡面文字接上的。");
	return "";
};

// ------------------------------------------------------------------ the levels and their colours
const LEVELS = [
	{ n: 1, name: T("白"), word: T("入门"), note: T("常常漏掉该做的事：忘了攻击、忘了用特性和训练家卡，出牌也时常不是最好的那一步。") },
	{ n: 2, name: T("绿"), word: T("休闲"), note: T("同样会犯迷糊，只是少得多。") },
	{ n: 3, name: T("紫"), word: T("稳健"), note: T("按这副卡组的打法认真打，偶尔才有一次疏漏。") },
	{ n: 4, name: T("金"), word: T("认真"), note: T("不犯疏漏；结束回合前会把还能做的事在心里试一遍，能多拿奖赏卡或直接赢就换打法。不偷看你的手牌和牌库。") },
	{ n: 5, name: T("彩"), word: T("深思"), note: T("不犯疏漏；每做一个决定之前，都把这副卡组的打法想做的事和另外几种做法各试一遍，一直试到你下一个回合打完，哪种局面赢面大就选哪种。它算的是奖赏卡的交换，不只是眼前这一下。不偷看你的手牌和牌库，所以每一步都要想一会儿。") }
];
App.levels = LEVELS;
App.levelInfo = function (n) { return LEVELS[core.levelOf(n) - 1]; };
// a small round mark in the level's colour
App.levelDot = function (n, lit) { return h("i", { class: "lv-dot lv" + n + (lit === false ? " off" : ""), "aria-hidden": "true" }); };
App.levelChip = function (n, text) { const L = App.levelInfo(n); return h("span", { class: "lv-chip lv" + L.n }, App.levelDot(L.n), text == null ? L.name : text); };
// the marks of a deck, one for each level: lit where the player has won with it against that level
App.deckMarks = function (deckId) {
	const p = core.progress(deckId);
	const box = h("span", { class: "lv-marks", role: "img", "aria-label": p.top ? T("赢过的档次：{0}", LEVELS.filter((L) => p.wins[L.n - 1] > 0).map((L) => L.name).join(T("、"))) : T("还没有赢过") });
	for (const L of LEVELS) box.appendChild(App.levelDot(L.n, p.wins[L.n - 1] > 0));
	return box;
};
App.deckTop = function (deckId) { return core.progress(deckId).top; };

// a compact deck row used on the home screen and in pickers
// fan: the deck's cards held as a fan go with it ("deal": they open as it appears)
function deckChip(id, label, onPick, marks, fan) {
	const d = core.listDecks().find((x) => x.id === Number(id));
	const el = h("button", { type: "button", class: "deck-chip" + (marks && d && App.deckTop(d.id) ? " top" + App.deckTop(d.id) : ""), onclick: onPick },
		fan && d && App.deckFan ? h("span", { class: "deck-chip-art" }, App.deckFan(d.id, { deal: fan === "deal", size: fan === "deal" ? "m" : "s", key: "chip", pics: fan === "again" ? "mirror" : "all" })) : null,
		h("span", { class: "deck-chip-label", text: label }),
		h("span", { class: "deck-chip-name", text: d ? d.name : T("选择卡组") }),
		h("span", { class: "deck-chip-sub" }, d ? T("{0} · {1} 张", d.kind === "precon" ? T("预组") : (d.kind === "user" ? T("我的卡组") : T("环境卡组")), d.total) : "", marks && d ? App.deckMarks(d.id) : null),
		icon("swap"));
	return el;
}
App.deckChip = deckChip;

// ------------------------------------------------------------------ language
// The three languages, each named in its own writing. Choosing one keeps it and loads the page again: the words of a
// language come in before the interface is built.
App.setLang = function (lang) {
	if (core.LANGS.indexOf(lang) < 0) return;
	const same = lang === T.lang;
	core.setPrefs({ lang: lang });
	if (same) render(); else location.reload();
};
function langButtons(cls) {
	const box = h("div", { class: "seg seg-lang" + (cls ? " " + cls : ""), role: "radiogroup", "aria-label": "Language" });
	for (const l of core.LANGS) {
		box.appendChild(h("button", { type: "button", class: "seg-item" + (l === T.lang ? " on" : ""), role: "radio", "aria-checked": l === T.lang ? "true" : "false", lang: T.htmlLang[l], "data-lang": l,
			onclick: function () { App.setLang(l); } }, T.names[l]));
	}
	return box;
}
// lang: off - this heading has to be readable to someone who cannot read the language the tool is in
const LANG_WORDS = [["en", "Language"], ["zh-CN", "语言"], ["ja", "言語"]];
// lang: on
// (each word is marked with the language it is in, as the names on the buttons are)
function langHead(tag) {
	const el = h(tag);
	LANG_WORDS.forEach(function (w, i) { if (i) el.appendChild(document.createTextNode(" · ")); el.appendChild(h("span", { lang: w[0], raw: w[1] })); });
	return el;
}

// ------------------------------------------------------------------ home
App.views.home = function () {
	const prefs = core.prefs();
	const main = page(T("牌桌"), { className: "page-home" });
	main.firstChild.insertBefore(App.mark("home-mark"), main.firstChild.firstChild);      // the tool's mark beside its name
	const body = main.body;
	body.classList.add("home");
	// until a language was chosen on this device: the choice, at the very top
	if (!core.lang()) {
		body.appendChild(h("section", { class: "panel panel-lang", "data-row": "lang-first" },
			h("div", { class: "lang-head" }, icon("globe"), langHead("b")),
			langButtons(),
			h("p", { class: "muted small", text: T("这个选择会记在这台设备上，之后可以在「设置」里改。") })));
	}
	// Two columns where there is room: what is played next on the left, everything else on the right.
	const lead = h("div", { class: "home-lead" }), rest = h("div", { class: "home-rest" });
	body.appendChild(lead); body.appendChild(rest);
	const saved = App.savedMatch ? App.savedMatch() : null;
	if (saved) {
		lead.appendChild(h("section", { class: "panel panel-accent home-resume" },
			h("div", { class: "panel-row" },
				h("div", null, h("h2", { text: saved.branch ? T("从录像接着打的一局还没打完") : T("有一局还没打完") }), h("p", { class: "muted", text: saved.branch && saved.names ? T("{0}  对  {1}", saved.names[0], saved.names[1]) : T("{0}  对  {1}", deckName(saved.playerDeck), deckName(saved.aiDeck)) }),
					saved.mode && App.leagueSaved && App.leagueSaved(saved.mode) ? h("p", { class: "muted small lg-saved", text: App.leagueSaved(saved.mode) }) : null),
				h("div", { class: "btn-col" },
					h("button", { type: "button", class: "btn btn-primary", onclick: function () { App.resumeMatch(); } }, icon("play"), T("继续")),
					h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { App.confirm(T("放弃这一局？不会记入战绩。"), T("放弃"), true).then(function (ok) { if (ok) { App.dropSavedMatch(); render(); } }); } }, T("放弃"))))));
	}
	const lesson = App.tutorCard && App.tutor ? App.tutor.status() : null;
	const newHere = !!lesson && !lesson.done && !lesson.skip && !lesson.going && !saved && !core.records().length;
	if (lesson && (newHere || lesson.going)) lead.appendChild(App.tutorCard(newHere ? "first" : "home", render));
	const all = core.listDecks();
	const has = (id) => all.some((d) => d.id === Number(id));
	let me = has(prefs.lastPlayerDeck) ? prefs.lastPlayerDeck : 9900005;
	let ai = prefs.lastAiDeck === 0 || has(prefs.lastAiDeck) ? prefs.lastAiDeck : 9900001;
	// The stage: the deck that will be played, held as a fan; the opponent; the few things a match is set up with;
	// and the one button that starts it.
	const start = h("section", { class: "panel stage" }, h("h2", { class: "sr", text: T("开一局") }));
	const meChip = deckChip(me, T("我用"), function () { App.pickDeck({ title: T("选择我的卡组"), current: me }).then(function (id) { if (id != null) { core.setPrefs({ lastPlayerDeck: id }); render(); } }); }, true, "deal");
	meChip.classList.add("stage-deck");
	const aiChip = ai === 0
		? h("button", { type: "button", class: "deck-chip", onclick: pickAi }, h("span", { class: "deck-chip-art" }, icon("dice")), h("span", { class: "deck-chip-label", text: T("对手") }), h("span", { class: "deck-chip-name", text: T("随机一副") }), h("span", { class: "deck-chip-sub", text: T("每局从全部卡组里随机") }), icon("swap"))
		: deckChip(ai, T("对手"), pickAi, false, Number(ai) === Number(me) ? "again" : "fan");      // (the same deck on both sides: one set of pictures)
	function pickAi() { App.pickDeck({ title: T("选择对手的卡组"), current: ai, random: true }).then(function (id) { if (id != null) { core.setPrefs({ lastAiDeck: id }); render(); } }); }
	start.appendChild(h("div", { class: "chips" }, meChip, aiChip));
	const firstSel = h("div", { class: "seg seg-first", role: "radiogroup", "aria-label": T("先后攻") });
	const firstNow = prefs.first || "coin";
	for (const opt of [["coin", T("投硬币")], ["me", T("我先攻")], ["ai", T("对手先攻")]]) {
		firstSel.appendChild(h("button", { type: "button", class: "seg-item" + (opt[0] === firstNow ? " on" : ""), role: "radio", "aria-checked": opt[0] === firstNow ? "true" : "false", onclick: function () { core.setPrefs({ first: opt[0] }); render(); } }, opt[1]));
	}
	const levelNow = core.levelOf(prefs.level);
	const levelSel = h("div", { class: "seg seg-lv", role: "radiogroup", "aria-label": T("电脑水平") });
	for (const L of LEVELS) {
		levelSel.appendChild(h("button", { type: "button", class: "seg-item lv" + L.n + (L.n === levelNow ? " on" : ""), role: "radio", "aria-checked": L.n === levelNow ? "true" : "false", "aria-label": T("{0}（{1}）", L.name, L.word), onclick: function () { core.setPrefs({ level: L.n }); render(); } }, App.levelDot(L.n), L.name));
	}
	const opts = h("div", { class: "stage-opts" });
	opts.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: T("电脑水平") }), levelSel));
	opts.appendChild(h("p", { class: "muted small lv-note" }, h("b", { class: "lv-word lv" + levelNow, text: App.levelInfo(levelNow).word }), App.levelInfo(levelNow).note + (ai !== 0 ? T(" 对手这副用{0}。", App.pilotLabel(ai)) : "")));
	opts.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: T("先后攻") }), firstSel));
	// the background the table will wear in this match (the deck's own, or the one for every match)
	if (App.mat) {
		const m = core.matOf(me);
		opts.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: T("牌桌背景") }),
			h("button", { type: "button", class: "mat-chip", "aria-label": T("牌桌背景：{0}", App.mat.nameOf(m.id)), onclick: function () { App.matPicker({ deck: me, onClose: function (why) { if (why !== "all") render(); } }); } },
				App.mat.thumb(m.id, 28, 28), h("span", { class: "mat-chip-name", text: App.mat.nameOf(m.id) }), m.own ? h("small", { text: T("这副卡组单独配的") }) : null, icon("swap"))));
	}
	const wonHere = core.progress(me).wins[levelNow - 1] > 0;
	opts.appendChild(h("p", { class: "muted small stage-goal" }, T.nodes("用「{0}」赢下这一档，这副卡组就点亮{1}{2}", deckName(me), App.levelChip(levelNow), wonHere ? T("（已经点亮）") : "")));
	// (the button comes before what the match is set up with: those are kept from the last match, and the button
	// is what is reached for first)
	// (one filled button on the page: while a match is left unfinished that is "continue", for somebody new it is
	// the lesson - and this one is tinted)
	start.appendChild(h("button", { type: "button", class: "btn btn-big " + (saved || newHere || (lesson && lesson.going) ? "btn-tint" : "btn-primary"), "data-act": "start", onclick: function () {
		const go = function () { App.startMatch({ playerDeck: me, aiDeck: ai, first: firstNow, level: levelNow }); };
		if (saved) App.confirm(T("开新的一局会放弃还没打完的那一局。"), T("开新局"), true).then(function (ok) { if (ok) go(); }); else go();
	} }, icon("play"), T("开始对战")));
	start.appendChild(opts);
	lead.appendChild(start);
	if (App.leagueCard) rest.appendChild(App.leagueCard());             // the gym challenge and tournaments (2.0.0)

	const recs = core.records().slice(0, 4);
	const recPanel = h("section", { class: "panel home-recent" }, h("div", { class: "panel-row" }, h("h2", { text: T("最近的对局") }), recs.length ? h("a", { class: "link", href: "#/records", text: T("全部战绩") }) : null));
	if (!recs.length) recPanel.appendChild(h("p", { class: "muted", text: T("还没有打过。预组卡组都已经放在「卡组」里，可以直接用。") }));
	else recPanel.appendChild(recordList(recs));
	rest.appendChild(recPanel);
	// the ways to everything else: the decks, the recordings, the positions to be played again, the rules
	const way = function (href, ic, label, note, onGo) {
		const kids = [h("span", { class: "way-ic" }, icon(ic)), h("span", { class: "way-text", text: label }), note ? h("small", { text: note }) : null, icon("back", "fwd")];
		return onGo ? h("button", { type: "button", class: "way", onclick: onGo }, kids) : h("a", { class: "way", href: href }, kids);
	};
	const nRec = core.recList ? core.recList().length : 0, nPuz = core.puzzles ? core.puzzles().length : 0;
	rest.appendChild(h("section", { class: "panel ways" },
		way("#/decks", "decks", T("卡组¦页面名"), T("{0} 副", all.length)),
		way("#/records", "chart", T("战绩和录像"), nRec ? T("{0} 份录像", nRec) : ""),
		way("#/puzzles", "target", T("错题本"), nPuz ? T("{0} 道", nPuz) : ""),
		App.rules ? way("", "book", T("规则速查"), "", function () { App.rules(); }) : null));
	if (lesson && !newHere && !lesson.going) rest.appendChild(App.tutorCard("home", render));
	body.appendChild(h("p", { class: "fine", text: T("非官方的个人练习工具，和宝可梦公司、任天堂、Creatures、GAME FREAK 没有关系。卡图在运行时从公开数据集载入，不随工具分发。") }));
	return main;
};
function recordList(recs) {
	const ul = h("ul", { class: "rec-list" });
	const have = new Set(core.recList().map(function (x) { return x.id; }));          // the matches that have a recording (2.0.0)
	for (const r of recs) {
		const play = r.rid && have.has(r.rid) ? h("button", { type: "button", class: "btn-icon rec-play", "data-rec": String(r.rid), "aria-label": T("回看这一局"), title: T("回看这一局"), onclick: function () { App.reviewOpen(String(r.rid)); } }, icon("play")) : null;
		ul.appendChild(h("li", { class: "rec " + (r.win ? "win" : "lose") + (play ? " has-play" : "") },
			h("span", { class: "rec-res", text: r.win ? T("胜") : T("负") }),
			h("span", { class: "rec-main" }, h("b", { text: r.meName }), h("i", { text: T(" 对 ") }), h("span", { text: r.aiName })),
			h("span", { class: "rec-sub" }, App.levelChip(core.recordLevel(r)), T("{0} · {1} 回合{2}", fmtDate(r.t), r.turns, recordReason(r) ? " · " + recordReason(r) : "")),
			play));
	}
	return ul;
}

// ------------------------------------------------------------------ records
App.views.records = function () {
	const recs = core.records();
	const main = page(T("战绩"), { sub: recs.length ? T("共 {0} 局", recs.length) : "" });
	const body = main.body;
	body.classList.add("rec-page");
	if (!recs.length) {
		// nothing played yet: a drawing, what will be here, and the way to the first match
		body.appendChild(h("section", { class: "panel empty" }, emptyArt("chart"), h("h3", { text: T("还没有对局") }), h("p", { text: T("打完一局后，结果会记在这里。") }),
			h("a", { class: "btn btn-primary", href: "#/" }, icon("play"), T("去打一局"))));
		if (core.puzzles().length) body.appendChild(puzzlePanel());
		return main;
	}
	const wins = recs.filter((r) => r.win).length, rate = Math.round(wins / recs.length * 100);
	// the share of wins as a ring, the three numbers it is made of, and how the last matches went (newest on the right)
	const last = recs.slice(0, 12).reverse();
	const strip = h("div", { class: "streak", role: "img", "aria-label": T("最近 {0} 局", last.length) + T("：") + last.map(function (r) { return r.win ? T("胜") : T("负"); }).join(" ") });
	for (const r of last) strip.appendChild(h("i", { class: r.win ? "w" : "l" }));
	body.appendChild(h("section", { class: "panel stats rec-sum" },
		h("div", { class: "ring" }, ringEl(wins / recs.length), h("div", { class: "stat ring-mid" }, h("b", { text: rate + "%" }), h("span", { text: T("胜率") }))),
		h("div", { class: "rec-sum-side" },
			h("div", { class: "rec-sum-nums" },
				h("div", { class: "stat" }, h("b", { text: String(recs.length) }), h("span", { text: T("对局") })),
				h("div", { class: "stat win" }, h("b", { text: String(wins) }), h("span", { text: T("胜") })),
				h("div", { class: "stat lose" }, h("b", { text: String(recs.length - wins) }), h("span", { text: T("负") }))),
			h("div", { class: "streak-box" }, h("small", { class: "muted", text: T("最近 {0} 局", last.length) }), strip))));
	const lvTable = h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", { text: T("对手水平") }), h("th", { class: "num", text: T("局") }), h("th", { class: "num", text: T("胜") }), h("th", { class: "num", text: T("胜率") }))));
	const lvBody = h("tbody");
	for (const L of LEVELS) {
		const mine = recs.filter((r) => core.recordLevel(r) === L.n), w = mine.filter((r) => r.win).length;
		lvBody.appendChild(h("tr", { class: "bar-row" + (mine.length ? "" : " none"), style: { "--p": (mine.length ? Math.round(w / mine.length * 100) : 0) + "%" } }, h("td", null, App.levelChip(L.n, h("span", { text: L.name + " · " + L.word }))), h("td", { class: "num", text: String(mine.length) }), h("td", { class: "num", text: String(w) }), h("td", { class: "num", text: mine.length ? Math.round(w / mine.length * 100) + "%" : "—" })));
	}
	lvTable.appendChild(lvBody);
	lvTable.classList.add("bar-tbl");
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("按对手水平") }), h("div", { class: "tbl-wrap" }, lvTable)));
	const by = new Map();
	for (const r of recs) { const k = r.meName; const e = by.get(k) || { n: 0, w: 0, id: Number(r.me) }; e.n++; if (r.win) e.w++; by.set(k, e); }
	const table = h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", { text: T("我用的卡组") }), h("th", { class: "col-lit", text: T("点亮") }), h("th", { class: "num", text: T("局") }), h("th", { class: "num", text: T("胜") }), h("th", { class: "num", text: T("胜率") }))));
	const tb = h("tbody");
	// (the five dots twice: in a column of their own, and - on a phone, where the name needs that room - under the name)
	for (const [k, e] of Array.from(by.entries()).sort((a, b) => b[1].n - a[1].n)) tb.appendChild(h("tr", { class: "bar-row", style: { "--p": Math.round(e.w / e.n * 100) + "%" } }, h("td", null, h("span", { text: k }), h("span", { class: "lit-under" }, App.deckMarks(e.id))), h("td", { class: "col-lit" }, App.deckMarks(e.id)), h("td", { class: "num", text: String(e.n) }), h("td", { class: "num", text: String(e.w) }), h("td", { class: "num", text: Math.round(e.w / e.n * 100) + "%" })));
	table.appendChild(tb);
	table.classList.add("bar-tbl");
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("按卡组") }), h("div", { class: "tbl-wrap" }, table), h("p", { class: "muted small lit-note", text: T("五个圆点是这副卡组赢过的档次：白、绿、紫、金、彩。清空战绩不会熄灭已经点亮的颜色。") })));
	body.appendChild(heatPanel(core.stats(recs)));
	const kept = core.recList().length;
	body.appendChild(puzzlePanel());
	body.appendChild(h("section", { class: "panel rec-all" }, h("div", { class: "panel-row" }, h("h2", { text: T("全部对局") }),
		h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { App.confirm(kept ? T("清空全部战绩？录像也会一起删掉。这一步不能撤销。") : T("清空全部战绩？这一步不能撤销。"), T("清空"), true).then(function (ok) { if (ok) { core.store.set("records", []); core.recClear().then(render, render); } }); } }, T("清空"))),
		// every match is kept as a recording since 2.0.0: the newest REC_KEEP of them
		h("p", { class: "muted small rec-note", "data-recs": String(kept), text: kept ? T("带 ▶ 的对局存着录像（现在 {0} 局，最多留最近 {1} 局）：可以一步一步回看，也可以从任意一步接着打。", kept, core.REC_KEEP) : T("从这一版起，打完的对局会存下录像：可以一步一步回看，也可以从任意一步接着打。") }),
		recordList(recs)));
	return main;
};

// a share as a ring (0 .. 1): the track, and the part of it that is won
function ringEl(share) {
	const s = document.createElementNS(NS, "svg"), R = 52, C = 2 * Math.PI * R, part = Math.max(0, Math.min(1, share || 0));
	s.setAttribute("viewBox", "0 0 120 120"); s.setAttribute("class", "ring-svg"); s.setAttribute("aria-hidden", "true");
	const circle = function (cls, dash) {
		const c = document.createElementNS(NS, "circle");
		c.setAttribute("cx", "60"); c.setAttribute("cy", "60"); c.setAttribute("r", String(R)); c.setAttribute("class", cls);
		if (dash) { c.setAttribute("stroke-dasharray", dash); c.setAttribute("transform", "rotate(-90 60 60)"); }
		return c;
	};
	s.appendChild(circle("ring-track"));
	if (part > 0) s.appendChild(circle("ring-arc", (C * part).toFixed(1) + " " + C.toFixed(1)));
	return s;
}
App.ringEl = ringEl;
// the drawing of a page on which nothing is yet (a few strokes of the tool's own)
const EMPTY_ART = {
	chart: "M14 82h68M24 82V58M40 82V40M56 82V50M72 82V28M20 26l14-8 14 6 14-10 14 4",
	target: "M48 18a30 30 0 1 0 0 60 30 30 0 0 0 0-60zM48 33a15 15 0 1 0 0 30 15 15 0 0 0 0-30zM48 46a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM70 20l8-8M78 12v10M78 12H68",
	cards: "M30 26h30a4 4 0 0 1 4 4v42a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4V30a4 4 0 0 1 4-4zM40 18h30a4 4 0 0 1 4 4v42M38 44h14M45 37v14",
};
function emptyArt(name) {
	const s = document.createElementNS(NS, "svg");
	s.setAttribute("viewBox", "0 0 96 96"); s.setAttribute("class", "art"); s.setAttribute("aria-hidden", "true");
	const pth = document.createElementNS(NS, "path");
	pth.setAttribute("d", EMPTY_ART[name] || EMPTY_ART.chart); pth.setAttribute("fill", "none"); pth.setAttribute("stroke", "currentColor"); pth.setAttribute("stroke-width", "3"); pth.setAttribute("stroke-linecap", "round"); pth.setAttribute("stroke-linejoin", "round");
	s.appendChild(pth);
	return s;
}
App.emptyArt = emptyArt;

// ------------------------------------------------------------------ the records as heat maps (2.0.0)
// Counted by core.stats(): my decks against the opponent's levels, my decks against the opponent's decks, and the
// last twelve weeks as a calendar. The colour of a cell says how its matches went - green: more won, red: more
// lost, the deeper the more one-sided - the number is the share of wins, the small one how many matches it stands for.
let heatView = "levels";
function heatCell(c, label) {
	if (!c || !c.n) return h("td", { class: "heat none", "aria-label": T("{0}：没有对局", label) }, "·");
	const p = c.w / c.n, a = 0.1 + Math.abs(p - 0.5) * 0.9, said = T("{0} 胜 / {1} 局", c.w, c.n);
	const td = h("td", { class: "heat", "data-n": String(c.n), "data-w": String(c.w), title: said, "aria-label": label + T("：") + said }, h("b", { text: Math.round(p * 100) + "%" }), h("small", { text: String(c.n) }));
	td.style.background = (p >= 0.5 ? "rgba(108, 199, 121, " : "rgba(238, 111, 98, ") + a.toFixed(2) + ")";
	return td;
}
// the name of a month as the language in use writes it short ("11月", "Nov")
function monthName(m) {
	try { return new Date(2000, m - 1, 1).toLocaleDateString(T.lang === "en" ? "en" : (T.lang === "ja" ? "ja" : "zh-CN"), { month: "short" }); } catch (e) { return String(m); }
}
function calendarEl(st) {
	const cols = core.calendar(st, 12), max = Math.max.apply(null, [1].concat([].concat.apply([], cols).map(function (d) { return d.n; })));
	const grid = h("div", { class: "cal", role: "group", "aria-label": T("最近 12 周，每天打了几局") });
	const say = h("p", { class: "muted small cal-say", "aria-live": "polite", text: T("点一天，看那天打了几局。") });
	for (const col of cols) {
		const c = h("div", { class: "cal-col" });
		for (const d of col) {
			const cell = h("button", { type: "button", class: "cal-day" + (d.later ? " later" : "") + (d.n ? " has" : ""), "data-day": d.key, "data-n": String(d.n), disabled: d.later ? true : null, "aria-label": d.key,
				onclick: function () { say.textContent = d.n ? T("{0}：{1} 局，{2} 胜", d.key, d.n, d.w) : T("{0}：没有对局", d.key); } }, h("i"));
			if (d.n) cell.firstChild.style.opacity = (0.3 + 0.7 * d.n / max).toFixed(2);
			c.appendChild(cell);
		}
		grid.appendChild(c);
	}
	// (2.1.0) over each week that a month begins in: the month; under the grid: what the depth of the colour means
	const months = h("div", { class: "cal-months", "aria-hidden": "true" });
	let before = "";
	for (const col of cols) {
		const first = col.find(function (d) { return !d.later; }) || col[0], m = first ? String(first.key).slice(5, 7) : "";
		months.appendChild(h("span", { text: m && m !== before ? monthName(Number(m)) : "" }));
		before = m || before;
	}
	const legend = h("div", { class: "cal-legend", "aria-hidden": "true" }, h("span", { text: T("少") }), [0.3, 0.55, 0.78, 1].map(function (o) { const i = h("i"); i.style.opacity = String(o); return h("b", null, i); }), h("span", { text: T("多") }));
	return h("div", { class: "cal-wrap" }, months, grid, legend, say, h("p", { class: "muted small", text: T("一列是一周（周一在上），最右边一列是这一周。颜色越深，那天打得越多。") }));
}
function heatPanel(st) {
	const sec = h("section", { class: "panel panel-heat" }), box = h("div", { class: "heat-box" });
	const seg = h("div", { class: "seg", role: "radiogroup", "aria-label": T("热图") });
	const share = function (c) { return c.n ? T("{0} 局，赢了 {1}%", c.n, Math.round(c.w / c.n * 100)) : T("还没有打过"); };
	function fill() {
		clear(box);
		sec.setAttribute("data-view", heatView);
		for (const b of Array.from(seg.children)) { const on = b.getAttribute("data-heat") === heatView; b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false"); }
		if (heatView === "days") { box.appendChild(calendarEl(st)); return; }
		const byLevel = heatView === "levels";
		const cols = byLevel ? LEVELS.map(function (L) { return { key: L.n - 1, head: App.levelChip(L.n, h("span", { text: L.name })), label: L.name }; }) : st.theirs.slice(0, 6).map(function (a) { return { key: a.name, head: h("span", { class: "heat-col", text: a.name }), label: shown(a.name) }; });
		const tbl = h("table", { class: "tbl heat-tbl " + (byLevel ? "by-levels" : "by-decks") }, h("thead", null, h("tr", null, h("th", { text: T("我用的卡组") }), cols.map(function (c) { return h("th", { class: "num", "aria-label": c.label }, c.head); }))));
		const tb = h("tbody");
		for (const m of st.mine.slice(0, 8)) tb.appendChild(h("tr", { "data-deck": m.name }, h("th", { scope: "row" }, h("span", { class: "heat-name", text: m.name })), cols.map(function (c) { return heatCell(byLevel ? m.levels[c.key] : m.vs[c.key], shown(m.name) + " · " + c.label); })));
		tbl.appendChild(tb);
		box.appendChild(h("div", { class: "tbl-wrap" }, tbl));
		box.appendChild(h("p", { class: "muted small", text: byLevel ? T("每一格是这副卡组对这一档电脑的胜率，小字是局数。绿色是赢得多，红色是输得多，颜色越深越一边倒。") : T("每一格是这副卡组对这副对手卡组的胜率，小字是局数。只列打得最多的几副。") }));
	}
	for (const o of [["levels", T("对手水平")], ["decks", T("对手卡组")], ["days", T("日历")]]) seg.appendChild(h("button", { type: "button", class: "seg-item", role: "radio", "data-heat": o[0], onclick: function () { heatView = o[0]; fill(); } }, o[1]));
	sec.appendChild(h("div", { class: "panel-row" }, h("h2", { text: T("热图") }), seg));
	sec.appendChild(h("p", { class: "heat-line small", "data-first": st.first.w + "/" + st.first.n, "data-second": st.second.w + "/" + st.second.n, "data-streak": st.streak.now + "/" + st.streak.best },
		T("先攻 {0} · 后攻 {1} · 最长连胜 {2} 局，现在连胜 {3} 局", share(st.first), share(st.second), st.streak.best, st.streak.now)));
	sec.appendChild(box);
	fill();
	return sec;
}

// ------------------------------------------------------------------ positions to be played again (2.0.0)
// On the records page: how many there are, and the way to them.
function puzzlePanel() {
	const list = core.puzzles(), open = list.filter(function (p) { return !p.solved; }).length;
	return h("section", { class: "panel panel-puzzles", "data-puzzles": String(list.length) }, h("div", { class: "panel-row" },
		h("div", null, h("h2", { text: T("错题本") }), h("p", { class: "muted small", text: list.length ? T("{0} 道残局，{1} 道还没解出来", list.length, open) : T("打完一局点「分析这一局」：当回合能赢却没赢的回合，会变成残局放到这里。") })),
		list.length ? h("a", { class: "btn btn-plain btn-sm", href: "#/puzzles" }, icon("target"), T("打开")) : null));
}
App.views.puzzles = function () {
	const list = core.puzzles();
	const main = page(T("错题本"), { back: "records", sub: list.length ? T("共 {0} 道", list.length) : "" });
	const body = main.body;
	body.appendChild(h("section", { class: "panel" }, h("p", { class: "muted", text: T("每一道都是你自己的对局里的一个回合：当时有一条能直接赢的走法，而那一局没有在那个回合赢下来。牌桌会摆回那一刻，目标是在这个回合里赢。残局不记入战绩，也不点亮颜色。") })));
	if (!list.length) {
		// none yet: a drawing, what will be here, and the way to where they come from
		body.appendChild(h("section", { class: "panel empty" }, emptyArt("target"), h("h3", { text: T("还没有残局") }), h("p", { text: T("现在还没有残局。打完一局后点「分析这一局」，找到的回合会自动放到这里。") }),
			h("a", { class: "btn btn-plain", href: "#/records" }, icon("chart"), T("去看战绩"))));
		return main;
	}
	const ul = h("ul", { class: "pz-list" });
	for (const p of list) {
		ul.appendChild(h("li", { class: "pz" + (p.solved ? " solved" : ""), "data-puzzle": p.id },
			h("span", { class: "pz-mark" }, p.solved ? icon("check") : icon("target")),
			h("span", { class: "pz-main" }, h("b", { text: T("第 {0} 回合", p.turn) }), h("span", { text: T("{0}  对  {1}", p.names[0], p.names[1]) })),
			h("span", { class: "pz-sub" }, App.levelChip(p.level), T("{0} · 试过 {1} 次，解出 {2} 次", fmtDate(p.t), p.tries, p.solved)),
			h("button", { type: "button", class: "btn btn-tint btn-sm pz-go", "data-act": "pz-open", onclick: function () { App.puzzleOpen(p.id); } }, p.tries ? T("再打") : T("开始")),
			h("button", { type: "button", class: "btn-icon pz-del", "aria-label": T("删掉这道残局"), title: T("删掉这道残局"), onclick: function () { core.puzzleDrop(p.id).then(render, render); } }, icon("trash"))));
	}
	body.appendChild(h("section", { class: "panel" }, h("div", { class: "panel-row" }, h("h2", { text: T("全部残局") }),
		h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { App.confirm(T("清空错题本？这一步不能撤销。"), T("清空"), true).then(function (ok) { if (ok) core.puzzleClear().then(render, render); }); } }, T("清空"))), ul));
	return main;
};

// Why a match of the records ended, in the language in use: from what the engine gave as the reason (kept with the
// record since 1.10.0); an older record only has the sentence as it was shown then.
function recordReason(r) {
	if (typeof r.raw === "string" && r.raw && App.zhResult) return App.zhResult(!!r.win, r.raw);
	return r.reason ? core.zhText(String(r.reason)) : "";
}
App.recordReason = recordReason;

// ------------------------------------------------------------------ settings
App.views.settings = function () {
	const prefs = core.prefs();
	const main = page(T("设置"));
	const body = main.body;
	function toggle(label, sub, key, onChange) {
		const input = h("input", { type: "checkbox", class: "switch", checked: prefs[key] ? true : null });
		input.addEventListener("change", function () { const p = {}; p[key] = input.checked; core.setPrefs(p); if (onChange) onChange(input.checked); });
		return h("label", { class: "row", "data-switch": key }, h("span", { class: "row-text" }, h("b", { text: label }), sub ? h("small", { text: sub }) : null), input);
	}
	function seg(label, key, options, sub) {
		const box = h("div", { class: "seg" });
		for (const o of options) box.appendChild(h("button", { type: "button", class: "seg-item" + (prefs[key] === o[0] ? " on" : ""), onclick: function () { const p = {}; p[key] = o[0]; core.setPrefs(p); render(); } }, o[1]));
		return h("div", { class: "row row-stack" }, h("span", { class: "row-text" }, h("b", { text: label }), sub ? h("small", { text: sub }) : null), box);
	}
	body.appendChild(h("section", { class: "panel panel-lang", "data-row": "lang" },
		h("div", { class: "lang-head" }, icon("globe"), langHead("h2")),
		langButtons(),
		h("p", { class: "muted small", text: T("界面、卡名、卡面文字和卡图都跟着换。没有这种语言版本的卡会照旧显示中文。") })));
	if (App.tutorCard) body.appendChild(App.tutorCard("settings", render));
	if (App.look) {
		const lookRow = h("div", { class: "look-row" });
		const fillLook = function () {
			clear(lookRow);
			const c = core.theme();
			lookRow.appendChild(App.look.thumb(c.mode, c, 45, 54));
			lookRow.appendChild(h("span", { class: "row-text" }, h("b", { text: App.look.nameOf(c) }), h("small", { text: T("整个工具的底色和文字颜色，对战画面也跟着变。") })));
			lookRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "look", onclick: function () { App.lookPicker({ onClose: fillLook }); } }, icon("drop"), T("选择")));
		};
		fillLook();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("配色") }), lookRow,
			h("p", { class: "muted small", text: T("现成的有浅色、米色、浅灰、深色（原来的样子）、纯黑，也可以跟随手机的浅色 / 深色模式；还可以自己挑一个背景色和一个强调色，文字、面板、边框会自动配成看得清的。") }),
			// (2.1.0) how the interface moves and what it is made of: less of both where that is wanted
			toggle(T("减少界面动效"), T("页面切换、面板弹出、牌扇展开这些界面上的动作都收短或去掉。设备本身设了「减弱动态效果」时，不用打开也是这样。对战里的动画在下面的「对战」里单独开关。"), "calm", function () { App.applyFeel(); }),
			toggle(T("不用半透明效果"), T("悬浮的导航栏和回看用的那一条改成不透明的底色。设备卡顿或者看不清时可以打开。"), "solid", function () { App.applyFeel(); })));
	}
	if (App.mat) {
		const matRow = h("div", { class: "mat-row" });
		const fillMat = function () {
			clear(matRow);
			const id = core.matOf(null).id, size = App.mat.thumbSize(54);
			matRow.appendChild(App.mat.thumb(id, size[0], size[1]));
			matRow.appendChild(h("span", { class: "row-text" }, h("b", { text: App.mat.nameOf(id) }), h("small", { text: T("每一局都用它，除非那副卡组单独配了一张。") })));
			matRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.matPicker({ onClose: fillMat }); } }, icon("image"), T("选择")));
		};
		fillMat();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("牌桌背景") }), matRow,
			h("p", { class: "muted small", text: T("对战时铺在整个牌桌下面。自带的有按属性配色的和纯色的；也可以上传自己的图片（最多 {0} 张，只存在这台设备上），能拖动、缩放、旋转，调暗和模糊。每副卡组还可以在卡组页里单独配一张。", core.MAT_MAX) })));
	}
	if (App.inspect) {
		const backRow = h("div", { class: "mat-row back-row" });
		const fillBack = function () {
			clear(backRow);
			backRow.appendChild(App.inspect.thumb(App.inspect.ownBack(), 40));
			backRow.appendChild(h("span", { class: "row-text" }, h("b", { text: T("卡背：{0}", App.inspect.nameOf()) }), h("small", { text: T("把卡牌翻过来时看到的那一面。") })));
			backRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "back", onclick: function () { App.inspect.backPicker({ onClose: fillBack }); } }, icon("image"), T("选择")));
		};
		fillBack();
		// a larger picture of the card that is looked at, asked for at another site: off unless the player switches it on
		const hdHost = (/^https?:\/\/([^\/:]+)/.exec(prefs.hdUrl) || ["", ""])[1];
		const hdInput = h("input", { type: "url", class: "input", value: prefs.hdUrl, inputmode: "url", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": T("高清图地址") });
		const hdRow = toggle(T("检视时加载高清图"), T("默认关闭。这个工具显示的卡图只有 300×419 像素，单独放大一张卡时会发虚。打开后，检视一张卡时另外向 {0} 要这张卡的大图：取到了、而且确实更大，就换上；取不到，还是原来的图。", hdHost), "hd", function () { App.inspect.forget(); });
		hdRow.dataset.row = "hd";
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("立体检视") }), backRow,
			h("p", { class: "muted small", text: T("看一张卡的详情时点那张大图，这张卡会单独放大：按住拖动可以转动它、翻到背面，表面的光跟着动，高罕卡带闪光；手机上还能打开「跟随手机」，晃手机卡牌也跟着动。卡背默认是这个工具自己画的，也可以换成自己上传的一张图片（只存在这台设备上）。") }),
			hdRow,
			h("div", { class: "row row-stack", "data-row": "hd-url" }, h("span", { class: "row-text" }, h("b", { text: T("高清图地址") }), h("small", { text: T("一般不用改。{set} 的位置填卡牌所属系列的代码，{no} 的位置填卡牌编号。") })),
				h("div", { class: "input-row" }, hdInput,
					h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "hd-save", onclick: function () {
						const v = hdInput.value.trim();
						if (!core.hdUrlOk(v)) { App.toast(T("地址要以 https:// 开头，并且带着 {set} 和 {no}"), 3200, "bad"); return; }
						core.setPrefs({ hdUrl: v }); App.inspect.forget(); App.toast(T("已保存")); render();
					} }, T("保存")),
					h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "hd-reset", onclick: function () { core.setPrefs({ hdUrl: core.HD_URL }); App.inspect.forget(); render(); } }, T("恢复默认")))),
			h("p", { class: "muted small", text: T("大图不是这个工具带的，也不存进这台设备：每次都是你的浏览器直接向对方的网站要，对方能看到你的 IP 和这个网页所在的网站。只在你检视某张卡的时候要那一张，不成批下载；关掉「显示卡图」时也不要。大图比平时的卡图大得多，用流量时留意。同一个编号的平行闪卡（★、★★ 那些）用的是同一张不带闪纹的大图；预组里的版本在对方那里没有图时，会改用同一张图的另一个版本。") })));
	}
	if (App.coin) {
		const coinRow = h("div", { class: "mat-row coin-row" });
		const fillCoin = function () {
			clear(coinRow);
			coinRow.appendChild(h("span", { class: "coin-thumb" }, App.coin.face("head", 0)));
			coinRow.appendChild(h("span", { class: "row-text" }, h("b", { text: T("硬币：{0}", App.coin.nameOf()) }), h("small", { text: T("对战里投硬币时看到的那一枚。") })));
			coinRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "coin", onclick: function () { App.coin.picker({ onClose: fillCoin }); } }, icon("dice"), T("选择")));
		};
		fillCoin();
		body.appendChild(h("section", { class: "panel", "data-row": "coin" }, h("h2", { text: T("硬币") }), coinRow,
			h("p", { class: "muted small", text: T("自带八枚，也可以自己做一枚：挑材质，给正面和反面各选一个图案，或者上传自己的图片。还能把它拿起来看：拖动转动、翻面、抛一次。只换外观，对战里投出正面还是反面不受影响。") }),
			h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "coin-view", onclick: function () { App.coin.view(); } }, icon("cube"), T("立体检视")),
				h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "coin-edit", onclick: function () { App.coin.editor({ onDone: fillCoin }); } }, icon("edit"), T("自己做一枚")))));
	}
	const imgPanel = h("section", { class: "panel" }, h("h2", { text: T("卡图") }),
		toggle(T("显示卡图"), T("运行时从公开的简体中文卡牌数据集载入（每张约 0.3 MB）。关掉就只显示文字卡面，省流量。"), "images", function () { App.dropImages(); }));
	if (core.cardLang !== "zh") {
		const zhRow = toggle(T("卡图用简体中文版"), T("卡名和卡面文字还是现在的语言，只有图片换成简体中文版的。这种语言的卡图载入不了、或者太慢时可以打开。"), "zhPics", function () { App.dropImages(); });
		zhRow.dataset.row = "zh-pics";
		imgPanel.appendChild(zhRow);
	}
	const urlInput = h("input", { type: "url", class: "input", value: prefs.imgBase, inputmode: "url", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": T("卡图地址前缀") });
	imgPanel.appendChild(h("div", { class: "row row-stack" }, h("span", { class: "row-text" }, h("b", { text: T("卡图地址前缀") }), h("small", { text: T("一般不用改。如果你有同样目录结构的镜像，可以换成它。") })),
		h("div", { class: "input-row" }, urlInput,
			h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () {
				let v = urlInput.value.trim();
				if (!/^https:\/\/[A-Za-z0-9.\-]+\/[^\s"'<>]*$/.test(v)) { App.toast(T("地址要以 https:// 开头"), 2600, "bad"); return; }
				if (!v.endsWith("/")) v += "/";
				core.setPrefs({ imgBase: v }); App.dropImages(); App.toast(T("已保存")); render();
			} }, T("保存")),
			h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { core.setPrefs({ imgBase: core.DEFAULT_IMG_BASE }); App.dropImages(); render(); } }, T("恢复默认")))));
	imgPanel.appendChild(h("div", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: T("已存到本机的卡图") }), h("small", { id: "img-cache-info", text: T("看过的卡图会存下来，离线也能显示。") })),
		h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () {
			if (!window.caches) { App.toast(T("这个浏览器不支持")); return; }
			caches.delete("ptcgtable-img").then(function () { App.dropImages(); App.toast(T("已清空")); });
		} }, T("清空"))));
	body.appendChild(imgPanel);
	if (window.caches) {
		caches.open("ptcgtable-img").then(function (c) { return c.keys(); }).then(function (keys) {
			const el = document.getElementById("img-cache-info");
			if (el) el.textContent = keys.length ? T("现在存了 {0} 张（约 {1} MB），离线也能显示；最多保留 300 张。", keys.length, Math.round(keys.length * 0.34)) : T("看过的卡图会存下来，离线也能显示；最多保留 300 张。");
		}).catch(function () { /* not available */ });
	}

	const animInput = h("input", { type: "checkbox", class: "switch", checked: App.animOn() ? true : null });
	animInput.addEventListener("change", function () { core.setPrefs({ anim: animInput.checked }); });
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("对战") }),
		h("label", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: T("动画") }), h("small", { text: T("对手出的牌先在中间放大亮一下，再飞到它去的位置；攻击、伤害、昏厥、抽牌、拿奖赏卡都有动作。对手回合里点一下牌桌，可以跳过正在播的这一段。") })), animInput),
		seg(T("对手出牌和动画的速度"), "aiSpeed", [[0, T("慢")], [1, T("正常")], [2, T("快")]]),
		toggle(T("对战提示"), T("能用的招式预计能击倒对手的战斗宝可梦时，在牌桌上标出来；点开一只宝可梦，会写出它的招式还差什么能量。"), "aids"),
		toggle(T("选卡时把同样的卡叠在一起"), T("从牌库、弃牌区里选卡时，同一张卡只占一格，角上写着张数；卡多的时候可以按类别筛。"), "stack"),
		toggle(T("结束回合前先确认"), T("还能用招式却点了「结束回合」时，会多问一句。"), "confirmEnd"),
		toggle(T("轮到我时震动提示"), T("仅部分安卓浏览器支持。"), "vibrate")));

	const dataPanel = h("section", { class: "panel" }, h("h2", { text: T("数据与备份") }),
		h("p", { class: "muted small", text: T("我的卡组、每张卡挑的版本、战绩、点亮的颜色、牌桌背景和卡背都只存在这台设备的浏览器里{0}换手机或清浏览器数据之前，先导出一份备份。", core.store.persistent ? T("。") : T("（当前浏览器不允许保存，关掉页面就会丢）。")) }));
	dataPanel.appendChild(h("div", { class: "btn-row" },
		h("button", { type: "button", class: "btn btn-plain", onclick: exportBackup }, T("导出备份")),
		h("button", { type: "button", class: "btn btn-plain", onclick: importBackup }, T("导入备份")),
		h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
			App.confirm(T("熄灭所有卡组已经点亮的颜色？战绩不受影响。这一步不能撤销。"), T("全部熄灭"), true).then(function (ok) { if (ok) { core.clearProgress(); App.toast(T("已熄灭")); render(); } });
		} }, T("熄灭全部颜色")),
		h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
			App.confirm(T("删除这台设备上的全部数据：我的卡组、挑好的卡面、战绩、点亮的颜色、牌桌背景（连同上传的图片）、上传的卡背图片和设置（配色也回到原来的深色；语言不变）。预组和环境卡组不受影响。"), T("全部删除"), true).then(function (ok) { if (ok) { core.clearAll(); if (App.mat) App.mat.wipe(); if (App.inspect) App.inspect.reset(); if (App.tutor) App.tutor.reset(); if (App.look) App.look.apply(); App.dropSavedMatch(); App.toast(T("已删除")); render(); } });
		} }, T("清除全部数据"))));
	body.appendChild(dataPanel);

	body.appendChild(h("section", { class: "panel about" }, h("h2", { text: T("关于") }),
		h("p", { text: T("牌桌 {0} · 个人自用的对战练习工具。", App.version) }),
		h("p", { class: "muted small", text: T("规则引擎、卡牌效果和电脑对手移植自开源项目 PtcgDeckAgent（Apache-2.0），界面为本工具另行制作。卡牌文字数据来自该项目；各版本卡图与编号信息来自公开的简体中文卡牌数据集，仅在运行时载入，不随工具分发，仅供个人学习使用。") }),
		h("p", { class: "muted small", text: T("本工具为非官方的爱好者作品，与宝可梦公司、任天堂、Creatures、GAME FREAK 无关，卡牌名称与图像的权利归各自权利人所有。") }),
		h("p", { class: "muted small", text: T("收录：{0} 张卡{1}，{2} 副卡组，{3} 个卡面版本。", Object.keys(core.data.cards).length, core.data.meta.auto ? T("（开源项目实现的 {0} 张，按官方卡表补录的 {1} 张，其中 {2} 张的效果是照卡面写的）", core.data.meta.auto.base_cards, core.data.meta.auto.count, core.data.meta.auto.hand || 0) : "", core.listDecks().length, core.data.meta.stats.prints) })));
	return main;
};
function exportBackup() {
	const base = core.exportBackup();
	const text = JSON.stringify(base);
	const name = "paizhuo-backup-" + new Date().toISOString().slice(0, 10) + ".json";
	// The pictures the player added as table backgrounds go into the file only: as text they would be megabytes.
	// The file is made ready before the button can be pressed, because sharing has to start right at the tap.
	// (So does the picture the player added as the back of the cards.)
	const pics = App.mat && base.mat ? base.mat.imgs.length : 0;
	const ownBack = !!(App.inspect && base.back && base.back.pic);
	const recs = core.recList().length;                             // the recordings (2.0.0): into the file only, like the pictures
	let fileText = text, file = null, ready = !pics && !ownBack && !recs;
	const makeFile = function () { try { file = new File([fileText], name, { type: "application/json" }); } catch (e) { file = null; } };
	const area = h("textarea", { class: "input area", readonly: true, rows: "6" });
	area.value = text;
	const buttons = function () {
		return [
			{ label: T("复制文字"), kind: "plain", onClick: function () { area.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { App.toast(T("已复制")); }, function () { if (ok) App.toast(T("已复制")); }); else App.toast(ok ? T("已复制") : T("请手动长按全选复制")); } },
			{ label: ready ? T("保存为文件") : T("正在准备文件…"), kind: "primary", grow: true, disabled: !ready, onClick: function () {
				if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: T("牌桌备份") }).catch(function () { /* cancelled */ }); return; }
				const url = URL.createObjectURL(new Blob([fileText], { type: "application/json" }));
				const a = h("a", { href: url, download: name });
				document.body.appendChild(a); a.click(); a.remove();
				setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
			} },
		];
	};
	const s = App.sheet({ title: T("导出备份"), body: [h("p", { class: "muted", text: T("把这份备份存到「文件」或发给自己。导入时选这个文件，或把下面的文字整段粘贴回来。") }),
		pics ? h("p", { class: "muted small backup-pics", text: T("你上传的 {0} 张背景图{1}只放在文件里；下面的文字里没有图片，用文字恢复时那几张图要重新上传。", pics, ownBack ? T("和卡背图片") : "") })
			: (ownBack ? h("p", { class: "muted small backup-pics", text: T("你上传的卡背图片只放在文件里；下面的文字里没有图片，用文字恢复时那张图要重新上传。") }) : null),
		recs ? h("p", { class: "muted small backup-recs", text: T("{0} 局对局的录像也只放在文件里；用文字恢复时，战绩都在，录像没有。", recs) }) : null, area], buttons: buttons() });
	if (ready) makeFile();
	else Promise.all([pics ? App.mat.backupImages().catch(function () { return null; }) : null, ownBack ? App.inspect.backupImage().catch(function () { return ""; }) : "", recs ? core.recExport().catch(function () { return null; }) : null]).then(function (got) {
		const more = {};
		if (got[0]) more.matImages = got[0];
		if (got[1]) more.backImage = got[1];
		if (got[2] && got[2].list.length) more.recordings = got[2];
		fileText = JSON.stringify(Object.assign({}, base, more));
	}, function () { /* the file then carries no pictures */ }).then(function () { ready = true; makeFile(); if (!s.closed) s.setButtons(buttons()); });
	return s;
}
function importBackup() {
	const fileInput = h("input", { type: "file", accept: "application/json,.json,text/plain", class: "file" });
	const area = h("textarea", { class: "input area", rows: "5", placeholder: T("或者把备份文字粘贴到这里") });
	const replace = h("input", { type: "checkbox", class: "switch" });
	const note = h("p", { class: "muted small", hidden: true });
	let big = null;                                    // a file with pictures in it is not put into the text box: too long to show
	fileInput.addEventListener("change", function () {
		const f = fileInput.files && fileInput.files[0];
		if (!f) return;
		if (f.size > 24 * 1024 * 1024) { App.toast(T("文件太大，不像是备份"), 2600, "bad"); return; }
		const rd = new FileReader();
		rd.onload = function () {
			const t = String(rd.result || "");
			if (t.length > 300000) { big = t; area.value = ""; area.hidden = true; note.hidden = false; note.textContent = T("已读入文件「{0}」（{1} MB，带图片）。", f.name, (t.length / 1048576).toFixed(1)); }
			else { big = null; area.hidden = false; note.hidden = true; area.value = t; }
		};
		rd.readAsText(f);
	});
	App.sheet({ title: T("导入备份"), body: [fileInput, note, area, h("label", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: T("先清掉现有数据再导入") }), h("small", { text: T("不勾：和现有的卡组、战绩合并。") })), replace)],
		buttons: [{ label: T("导入"), kind: "primary", grow: true, onClick: function (s) {
			let obj;
			try { obj = JSON.parse(big == null ? area.value : big); } catch (e) { App.toast(T("这不是有效的备份文字"), 2600, "bad"); return; }
			const mode = replace.checked ? "replace" : "merge";
			let r;
			try { r = core.importBackup(obj, mode); } catch (e) { App.toast(String(e.message || e), 3000, "bad"); return; }
			if (App.look) App.look.apply();                       // a backup that replaces the settings brings its look along
			s.close();
			let recsIn = 0;
			const tell = function (back) {
				const here = new Set(core.mats().imgs.map(function (im) { return im.id; }));
				const n = obj.matImages && typeof obj.matImages === "object" ? Object.keys(obj.matImages).filter(function (id) { return here.has(id); }).length : 0;
				App.toast(T("已导入 {0} 副卡组、{1} 条战绩{2}{3}{4}{5}", r.decks, r.records, r.notes ? T("、{0} 份卡组笔记", r.notes) : "", n ? T("、{0} 张背景图", n) : "", back === true && r.back ? T("、卡背图片") : "", recsIn ? T("、{0} 局录像", recsIn) : ""), 3000);
				render();
			};
			// The player's pictures are put back after the rest (they are opened and saved one by one): the backgrounds
			// of the table first, then the back of the cards - replacing empties the place both are kept in.
			const backToo = function () { if (App.inspect) App.inspect.restoreImage(obj).then(tell, function () { tell(false); }); else tell(false); };
			const picsToo = function () { if (App.mat) App.mat.restoreImages(obj, mode).then(backToo, backToo); else backToo(); };
			// the recordings first (replacing: the ones of this device go with its records)
			(mode === "replace" ? core.recClear() : Promise.resolve()).then(function () { return obj.recordings ? core.recImport(obj.recordings) : 0; }).then(function (k) { recsIn = k || 0; }, function () { recsIn = 0; }).then(picsToo);
		} }] });
}

// ------------------------------------------------------------------ where the recordings are kept
// The store for larger things core.js asks for (put / get / has / del / keys / clear, each a promise), in the
// browser's cache storage under a name of this tool's own - where the player's pictures are kept too (mat.js),
// and for the same reasons: there is room, and the small store for settings is left alone. The addresses are only
// names: nothing is ever requested from them. What cannot be stored (private browsing, no room) stays in memory
// until the page is closed, and put() answers false.
function cacheBlobs(name) {
	const mem = new Map();
	const urlOf = function (k) { return location.origin + "/" + name + "/" + k; };
	const openStore = function (make) {
		const cs = window.caches;
		if (!cs || typeof cs.open !== "function") return Promise.reject(new Error("no store"));
		if (make || typeof cs.has !== "function") return cs.open(name);
		return cs.has(name).then(function (there) { return there ? cs.open(name) : null; });
	};
	return {
		persistent: !!window.caches,
		put: function (k, text) {
			return openStore(true).then(function (c) { return c.put(urlOf(k), new Response(String(text), { headers: { "content-type": "application/json" } })); })
				.then(function () { mem.delete(k); return true; }, function () { mem.set(k, String(text)); return false; });
		},
		get: function (k) {
			if (mem.has(k)) return Promise.resolve(mem.get(k));
			return openStore().then(function (c) { return c ? c.match(urlOf(k)) : null; }).then(function (r) { return r ? r.text() : null; }).catch(function () { return null; });
		},
		has: function (k) {
			if (mem.has(k)) return Promise.resolve(true);
			return openStore().then(function (c) { return c ? c.match(urlOf(k)) : null; }).then(function (r) { return !!r; }).catch(function () { return false; });
		},
		del: function (k) {
			const had = mem.delete(k);
			return openStore().then(function (c) { return c ? c.delete(urlOf(k)) : false; }).then(function (ok) { return ok || had; }, function () { return had; });
		},
		keys: function () {
			const pre = "/" + name + "/";
			return openStore().then(function (c) { return c ? c.keys() : []; }).then(function (reqs) {
				const out = new Set(mem.keys());
				for (const q of reqs) { const p = new URL(q.url).pathname; if (p.indexOf(pre) === 0) out.add(decodeURIComponent(p.slice(pre.length))); }
				return Array.from(out);
			}).catch(function () { return Array.from(mem.keys()); });
		},
		clear: function () {
			mem.clear();
			return window.caches && typeof window.caches.delete === "function" ? window.caches.delete(name).then(function () { return true; }, function () { return false; }) : Promise.resolve(true);
		},
	};
}

// ------------------------------------------------------------------ start
App.offerUpdate = function (apply) {
	const t = App.toast(T("有新版本，点这里更新"), 15000, "act");
	t.dataset.keep = "1";
	t.addEventListener("click", function () { apply(); });
};
App.start = function (o) {
	App.GD = o.GD; App.PTCG = o.PTCG; App.version = o.version;
	let storage = null;
	try { storage = window.localStorage; } catch (e) { storage = null; }
	core = App.core = o.PTCG.create({ GD: o.GD, data: o.data, storage: storage, blobs: cacheBlobs("ptcgtable-rec") });
	shown = core.zhText;
	T.map = core.zhText;                                   // names and engine sentences inside translated sentences
	if (App.initSay) App.initSay(core);                    // what the engine says, in the language in use (say.js)
	langPic.mode = core.langPicCors && !core.langPicPlain() ? "cors" : "plain";
	if (App.initTheme) App.initTheme(core);
	if (App.initDecks) App.initDecks(core);
	if (App.initGuide) App.initGuide(core, o.data.guides);
	if (App.initMat) App.initMat(core);
	if (App.initInspect) App.initInspect(core);
	if (App.initTutor) App.initTutor(core);
	if (App.initLeague) App.initLeague(core);
	if (App.initCoin) App.initCoin(core);
	if (App.initBattle) App.initBattle(core);
	const p = core.prefs();
	if (p.confirmEnd === undefined) core.setPrefs({ confirmEnd: true });
	// ?lang=ja in the address chose the language of this start (boot.js): it is kept, and taken out of the address
	if (window.PTCG_LANG_ASKED && core.LANGS.indexOf(window.PTCG_LANG_ASKED) >= 0) {
		core.setPrefs({ lang: window.PTCG_LANG_ASKED });
		try {
			const u = new URL(location.href);
			u.searchParams.delete("lang");
			history.replaceState(null, "", u.pathname + u.search + u.hash);
		} catch (e) { /* the address stays as it is */ }
	}
	render();
	if (window.__ptcgUpdate) { App.offerUpdate(window.__ptcgUpdate); window.__ptcgUpdate = null; }
	// ask the browser not to throw this site's data away when the device runs low on space (best effort)
	try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* fine */ }); } catch (e) { /* fine */ }
};
})();
