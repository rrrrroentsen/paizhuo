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
			else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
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
	decks: "M5 6.5h10a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 15 20.5H5A1.5 1.5 0 0 1 3.5 19V8A1.5 1.5 0 0 1 5 6.5zM7.5 4h10A2.5 2.5 0 0 1 20 6.5V17",
	chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
	gear: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM4 12a8 8 0 0 1 .2-1.7L2.5 9l2-3.4 2 .8a8 8 0 0 1 2.9-1.7L9.8 2.5h4.4l.4 2.2a8 8 0 0 1 2.9 1.7l2-.8 2 3.4-1.7 1.3a8 8 0 0 1 0 3.4l1.7 1.3-2 3.4-2-.8a8 8 0 0 1-2.9 1.7l-.4 2.2H9.8l-.4-2.2a8 8 0 0 1-2.9-1.7l-2 .8-2-3.4 1.7-1.3A8 8 0 0 1 4 12z",
	back: "M15 5l-7 7 7 7",
	close: "M6 6l12 12M18 6L6 18",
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

// ------------------------------------------------------------------ game vocabulary
const TYPES = { G: ["草", "g"], R: ["火", "r"], W: ["水", "w"], L: ["雷", "l"], P: ["超", "p"], F: ["斗", "f"], D: ["恶", "d"], M: ["钢", "m"], Y: ["妖", "y"], N: ["龙", "n"], C: ["无", "c"] };
const KIND_ZH = { Pokemon: "宝可梦", Item: "物品", Supporter: "支援者", Stadium: "竞技场", Tool: "宝可梦道具", "Basic Energy": "基本能量", "Special Energy": "特殊能量" };
const STAGE_ZH = { Basic: "基础", "Stage 1": "1阶进化", "Stage 2": "2阶进化", VSTAR: "VSTAR", VMAX: "VMAX" };
const STATUS_ZH = { poisoned: "毒", burned: "灼", asleep: "眠", paralyzed: "麻", confused: "乱" };
const STATUS_FULL = { poisoned: "中毒", burned: "灼伤", asleep: "睡眠", paralyzed: "麻痹", confused: "混乱" };
App.TYPES = TYPES; App.KIND_ZH = KIND_ZH; App.STAGE_ZH = STAGE_ZH; App.STATUS_ZH = STATUS_ZH; App.STATUS_FULL = STATUS_FULL;

function energy(letter, cls) {
	const t = TYPES[letter];
	if (!t) return h("span", { class: "en en-x" + (cls ? " " + cls : ""), text: letter === "" ? "" : "?" });
	return h("span", { class: "en en-" + t[1] + (cls ? " " + cls : ""), title: t[0] + "能量", text: t[0] });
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
		if (c.mechanic === "Radiant") parts.push("光辉");
		if (c.evolves_from) parts.push("由 " + c.evolves_from + " 进化");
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
// Every card is drawn as text first; the picture (loaded from the public dataset at run time) goes on top when it
// arrives and simply disappears again if it cannot be loaded.
const imgCache = new Map();
const failedUrls = new Set();
function imgFor(key, url) {
	let img = imgCache.get(key);
	if (!img || img.dataset.src !== url) {
		img = h("img", { class: "card-img", alt: "", draggable: "false", decoding: "async", crossorigin: "anonymous", referrerpolicy: "no-referrer" });
		img.dataset.src = url;
		img.addEventListener("error", function () { failedUrls.add(url); img.remove(); });
		img.addEventListener("load", function () { img.classList.add("ok"); });
		img.src = url;
		imgCache.set(key, img);
		if (imgCache.size > 900) { const first = imgCache.keys().next().value; imgCache.delete(first); }
	}
	return img;
}
App.dropImages = function () { imgCache.clear(); };

function face(c, size) {
	const f = h("div", { class: "face" });
	if (!c) { f.appendChild(h("div", { class: "face-name", text: "？" })); return f; }
	const isPk = c.card_type === "Pokemon";
	const top = h("div", { class: "face-top" }, h("span", { class: "face-name", text: c.name }));
	if (isPk) top.appendChild(h("span", { class: "face-hp", text: String(c.hp || "") }));
	f.appendChild(top);
	if (size === "s" || size === "b" || size === "xs") {
		f.appendChild(h("div", { class: "face-kind", text: isPk ? (STAGE_ZH[c.stage] || "") + (c.mechanic && c.mechanic !== "Radiant" && c.name.indexOf(c.mechanic) < 0 ? " " + c.mechanic : "") : (KIND_ZH[c.card_type] || "") }));
		return f;
	}
	f.appendChild(h("div", { class: "face-kind", text: kindLine(c) }));
	const body = h("div", { class: "face-body" });
	if (isPk) {
		for (const ab of c.abilities || []) body.appendChild(h("div", { class: "face-ab" }, h("b", { text: "特性" }), " " + ab.name));
		for (const at of c.attacks || []) {
			body.appendChild(h("div", { class: "face-at" }, cost(at.cost, "sm"), h("span", { class: "face-at-name", text: at.name }), h("span", { class: "face-at-dmg", text: at.damage || "" })));
		}
	} else {
		const text = String(c.description || "").replace(/\s+/g, " ").trim();
		if (text) body.appendChild(h("div", { class: "face-text", text: text }));
		else if (c.energy_provides) { body.className = "face-body face-big"; body.appendChild(energy(String(c.energy_provides).charAt(0))); }     // basic energy: just its symbol
	}
	if (body.firstChild) f.appendChild(body);
	return f;
}

// view: { uid, print: [collection, index] | null, id?: instance id }   opts: { size: "s" | "m" | "l", key?, noImg?, badge? }
function cardEl(view, opts) {
	opts = opts || {};
	const size = opts.size || "m";
	const c = view && view.uid ? core.card(view.uid) : null;
	const el = h("div", { class: "card card-" + size + " " + typeClass(c) });
	el.appendChild(face(c, size));
	const prefs = core.prefs();
	if (c && prefs.images && !opts.noImg && view.print) {
		const url = core.imageUrl(view.print);
		if (url && !failedUrls.has(url)) el.appendChild(imgFor((opts.key || "c") + ":" + (view.id != null ? view.id : view.uid) + ":" + size, url));
	}
	if (opts.badge && view.print) {
		const p = core.printsOf(view.uid).find((x) => x[0] === view.print[0] && x[1] === view.print[1]);
		if (p && p[3] && core.rarityRank(p[3]) >= 76) el.appendChild(h("span", { class: "rar " + rarityClass(p[3]), text: p[3] }));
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
	if (!c) { box.appendChild(h("p", { text: "没有这张卡的数据" })); return box; }
	const isPk = c.card_type === "Pokemon";
	const head = h("div", { class: "ctext-head" }, h("h3", { text: c.name }));
	if (isPk) head.appendChild(h("span", { class: "ctext-hp" }, "HP ", h("b", { text: String(c.hp) }), energy(c.energy_type, "sm")));
	box.appendChild(head);
	box.appendChild(h("div", { class: "ctext-kind" }, kindLine(c), c.name_en ? h("span", { class: "en-name", raw: "　" + c.name_en }) : null));
	if (isPk) {
		for (const ab of c.abilities || []) {
			box.appendChild(h("div", { class: "ctext-block" }, h("div", { class: "ctext-row" }, h("span", { class: "tag tag-ab", text: "特性" }), h("b", { text: ab.name })), h("p", { text: ab.text || "" })));
		}
		for (const at of c.attacks || []) {
			box.appendChild(h("div", { class: "ctext-block" }, h("div", { class: "ctext-row" }, cost(at.cost), h("b", { text: at.name }), at.is_vstar_power ? h("span", { class: "tag", text: "VSTAR力量" }) : null, h("span", { class: "ctext-dmg", text: at.damage || "" })), at.text ? h("p", { text: at.text }) : null));
		}
		const foot = h("div", { class: "ctext-foot" });
		foot.appendChild(h("span", null, "弱点 ", c.weakness_energy ? [energy(c.weakness_energy, "sm"), " " + (c.weakness_value || "")] : "—"));
		foot.appendChild(h("span", null, "抗性 ", c.resistance_energy ? [energy(c.resistance_energy, "sm"), " " + (c.resistance_value || "")] : "—"));
		const rc = Number(c.retreat_cost) || 0;
		foot.appendChild(h("span", null, "撤退 ", rc ? cost("C".repeat(rc), "sm") : "0"));
		box.appendChild(foot);
		if (c.mechanic === "ex" || c.mechanic === "V") box.appendChild(h("p", { class: "ctext-rule", text: "宝可梦" + c.mechanic + "规则：昏厥时，对手拿取2张奖赏卡。" }));
	} else {
		for (const para of String(c.description || "").split(/\n\s*\n/)) if (para.trim()) box.appendChild(h("p", { class: "ctext-desc", text: para.trim() }));
		if (c.card_type === "Supporter") box.appendChild(h("p", { class: "ctext-rule", text: "支援者：自己的回合只能使用1张。" }));
		if (c.mechanic === "ACE SPEC") box.appendChild(h("p", { class: "ctext-rule", text: "ACE SPEC：卡组里只能放1张。" }));
	}
	return box;
}
App.cardText = cardText;

// The big card of a detail view is a button: it takes the card out on its own, to be turned over in the hand
// (inspect.js). Where no big card is shown (pictures are off) a small button does the same.
function bigCard(view, card) {
	if (!App.inspect) return card;
	const c = core.card(view.uid), v = { uid: view.uid, print: view.print || null };
	return h("button", { type: "button", class: "big-card", "data-act": "inspect", "aria-label": "立体检视：" + (c ? c.name : "卡牌"), onclick: function () { App.inspect.open(v); } }, card, h("span", { class: "big-hint" }, icon("cube"), "立体检视"));
}
function inspectButton(view) {
	if (!App.inspect) return null;
	const v = { uid: view.uid, print: view.print || null };
	return h("button", { type: "button", class: "btn btn-ghost btn-sm insp-open", "data-act": "inspect", onclick: function () { App.inspect.open(v); } }, icon("cube"), "立体检视");
}
App.bigCard = bigCard; App.inspectButton = inspectButton;

// A card detail overlay. extra: elements shown under the text (attached cards, buttons ...)
App.showCard = function (view, extra) {
	const c = core.card(view.uid);
	// with pictures off the big card would only repeat the text below it
	const showBig = core.prefs().images && view.print && core.imageUrl(view.print);
	const big = showBig ? bigCard(view, cardEl(view, { size: "l", key: "detail" })) : null;
	const info = h("div", { class: "detail-info" }, cardText(view.uid));
	const prints = core.printsOf(view.uid);
	if (view.print) {
		const p = prints.find((x) => x[0] === view.print[0] && x[1] === view.print[1]);
		if (p) { const pi = core.printInfo(p); info.appendChild(h("div", { class: "print-line" }, h("span", { class: "rar " + rarityClass(pi.rarity), text: pi.rarity || "—" }), h("span", { text: pi.collection + (pi.number ? " · " + pi.number : "") }))); }
	}
	if (c && core.cardStatus(view.uid) === "unimplemented") info.appendChild(h("p", { class: "warn", text: "这张卡的效果在规则引擎里还没有实现，对战时只会按白板处理。" }));
	const autoNote = App.autoNote(view.uid);
	if (autoNote) info.appendChild(h("p", { class: "muted small auto-note", text: autoNote }));
	if (!big && c) append(info, inspectButton(view));
	if (extra) append(info, extra);
	return App.sheet({ title: c ? c.name : "卡牌", className: "sheet-detail", body: h("div", { class: "detail" + (big ? "" : " detail-text") }, big ? h("div", { class: "detail-card" }, big) : null, info) });
};

// ------------------------------------------------------------------ sheets (bottom sheet on phones, dialog on wide screens)
const layer = document.getElementById("layer");
const openSheets = [];
App.sheet = function (o) {
	// a sheet that has to be answered (a choice in the match, its result) is not left waiting behind a card that is being looked at
	if (o.modal && App.inspect) App.inspect.close(true);
	const wrap = h("div", { class: "sheet-wrap" + (o.className ? " " + o.className : "") + (o.wide ? " wide" : "") });
	const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true" });
	const ctl = { el: wrap, sheet, closed: false, min: false };
	const head = h("div", { class: "sheet-head" });
	const titleBox = h("div", { class: "sheet-title" }, h("h2", { text: o.title || "" }), o.sub ? h("p", { text: o.sub }) : null);
	head.appendChild(titleBox);
	if (o.peek) head.appendChild(h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { ctl.minimize(true); } }, icon("eye"), "看牌桌"));
	const closable = o.closable !== false;
	if (closable) head.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": "关闭", onclick: function () { ctl.close("x"); } }, icon("close")));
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
			const btn = h("button", { type: "button", class: "btn " + (b.kind ? "btn-" + b.kind : "btn-plain"), disabled: b.disabled ? true : null, onclick: function () { if (b.onClick) b.onClick(ctl); } }, b.icon ? icon(b.icon) : null, b.label);
			if (b.grow) btn.classList.add("grow");
			foot.appendChild(btn);
		}
	};
	ctl.setButtons(o.buttons);
	ctl.setTitle = function (t, s) { clear(titleBox); titleBox.appendChild(h("h2", { text: t || "" })); if (s) titleBox.appendChild(h("p", { text: s })); };
	wrap.appendChild(h("div", { class: "sheet-shade", onclick: function () { if (closable && !o.modal) ctl.close("shade"); } }));
	wrap.appendChild(sheet);
	const pill = h("button", { type: "button", class: "sheet-pill", onclick: function () { ctl.minimize(false); } }, icon("back", "up"), o.pillLabel || "回到选择");
	wrap.appendChild(pill);
	ctl.minimize = function (on) { ctl.min = !!on; wrap.classList.toggle("min", ctl.min); if (o.onMinimize) o.onMinimize(ctl.min); };
	ctl.close = function (why) {
		if (ctl.closed) return;
		ctl.closed = true;
		const i = openSheets.indexOf(ctl);
		if (i >= 0) openSheets.splice(i, 1);
		wrap.classList.add("out");
		setTimeout(function () { wrap.remove(); }, 180);
		if (o.onClose) o.onClose(why);
	};
	ctl.closable = closable;
	layer.appendChild(wrap);
	openSheets.push(ctl);
	requestAnimationFrame(function () { wrap.classList.add("in"); });
	return ctl;
};
App.closeAllSheets = function () { if (App.inspect) App.inspect.close(true); for (const s of openSheets.slice()) s.close("all"); };
document.addEventListener("keydown", function (e) {
	if (e.key !== "Escape" || !openSheets.length) return;
	const top = openSheets[openSheets.length - 1];
	if (top.min) return;
	if (top.closable) top.close("esc");
});
App.confirm = function (text, okLabel, danger, title) {
	return new Promise(function (resolve) {
		let answered = false;
		App.sheet({
			title: title || "确认", className: "sheet-confirm", body: h("p", { class: "confirm-text", text: text }),
			buttons: [
				{ label: "取消", kind: "plain", onClick: function (s) { answered = true; s.close(); resolve(false); } },
				{ label: okLabel || "确定", kind: danger ? "danger" : "primary", grow: true, onClick: function (s) { answered = true; s.close(); resolve(true); } },
			],
			onClose: function () { if (!answered) resolve(false); },
		});
	});
};
const toasts = document.getElementById("toasts");
// the notes that have had their say are taken away - not one that waits for a tap (the offer of a new version)
App.clearToasts = function () { for (const t of Array.from(toasts.children)) if (!t.dataset.keep) t.remove(); };
App.toast = function (text, ms, kind) {
	const t = h("div", { class: "toast" + (kind ? " toast-" + kind : ""), text: text });
	toasts.appendChild(t);
	while (toasts.children.length > 3) toasts.firstChild.remove();
	requestAnimationFrame(function () { t.classList.add("in"); });
	setTimeout(function () { t.classList.remove("in"); setTimeout(function () { t.remove(); }, 250); }, ms || 2200);
	return t;
};

// ------------------------------------------------------------------ navigation
const root = document.getElementById("app");
const TABS = [["home", "对战", "play"], ["decks", "卡组", "decks"], ["records", "战绩", "chart"], ["settings", "设置", "gear"]];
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
function render() {
	const r = parseHash();
	let name = App.views[r.name] ? r.name : "home";
	if (name === "battle" && !App.battleActive()) name = "home";
	App.closeAllSheets();
	if (currentView === "battle" && name !== "battle" && App.battleLeave) App.battleLeave();
	currentView = name;
	clear(root);
	root.className = "app view-" + name;
	const view = App.views[name](r.args);
	if (name !== "battle") {
		const nav = h("nav", { class: "nav" });
		const tabName = name === "deck" || name === "edit" ? "decks" : (name === "setup" ? "home" : name);
		for (const t of TABS) nav.appendChild(h("a", { class: "nav-item" + (t[0] === tabName ? " on" : ""), href: "#/" + (t[0] === "home" ? "" : t[0]) }, icon(t[2]), h("span", { text: t[1] })));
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
	const head = h("header", { class: "page-head" });
	if (opts.back) head.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": "返回", onclick: function () { if (typeof opts.back === "function") opts.back(); else App.go(opts.back === true ? "" : opts.back); } }, icon("back")));
	head.appendChild(h("div", { class: "page-title" }, h("h1", { text: title }), opts.sub ? h("p", { text: opts.sub }) : null));
	if (opts.actions) append(head, opts.actions);
	main.appendChild(head);
	const body = h("div", { class: "page-body" });
	main.appendChild(body);
	main.body = body;
	return main;
}
App.page = page;

// ------------------------------------------------------------------ shared pieces
function deckName(id) { const d = core.deckJson(id); return d ? (d.deck_name || "卡组 " + id) : "（已删除的卡组）"; }
App.deckName = deckName;
function fmtDate(t) {
	const d = new Date(t);
	const p = (n) => String(n).padStart(2, "0");
	return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + p(d.getHours()) + ":" + p(d.getMinutes());
}
App.fmtDate = fmtDate;
const PILOT_ZH = { tuned: "专属打法", archetype: "同系打法", general: "通用打法", generic: "通用打法" };
App.pilotLabel = function (deckId) { return PILOT_ZH[core.aiPilotKind(deckId)] || "通用打法"; };

// what to say about a card that was added from the official card list rather than implemented by the engine's authors
App.autoNote = function (uid) {
	const k = core.autoKind(uid);
	if (k === "wired") return "补录卡：招式效果是照着规则引擎里文字相同的卡接上的（只换了数字）。要是发现和卡面写的不一样，以卡面为准。";
	if (k === "plain") return "补录卡：招式没有附带效果，按卡面的数值结算。";
	if (k === "trainer") return "补录卡：开源项目没有做这张卡，效果是这个工具照卡面文字接上的。";
	return "";
};

// ------------------------------------------------------------------ the four levels and their colours
const LEVELS = [
	{ n: 1, name: "白", word: "入门", note: "常常漏掉该做的事：忘了攻击、忘了用特性和训练家卡，出牌也时常不是最好的那一步。" },
	{ n: 2, name: "绿", word: "休闲", note: "同样会犯迷糊，只是少得多。" },
	{ n: 3, name: "紫", word: "稳健", note: "按这副卡组的打法认真打，偶尔才有一次疏漏。" },
	{ n: 4, name: "金", word: "认真", note: "不犯疏漏；结束回合前会把还能做的事在心里试一遍，能多拿奖赏卡或直接赢就换打法。不偷看你的手牌和牌库。" }
];
App.levels = LEVELS;
App.levelInfo = function (n) { return LEVELS[core.levelOf(n) - 1]; };
// a small round mark in the level's colour
App.levelDot = function (n, lit) { return h("i", { class: "lv-dot lv" + n + (lit === false ? " off" : ""), "aria-hidden": "true" }); };
App.levelChip = function (n, text) { const L = App.levelInfo(n); return h("span", { class: "lv-chip lv" + L.n }, App.levelDot(L.n), text == null ? L.name : text); };
// the four marks of a deck: lit where the player has won with it against that level
App.deckMarks = function (deckId) {
	const p = core.progress(deckId);
	const box = h("span", { class: "lv-marks", role: "img", "aria-label": p.top ? "赢过的档次：" + LEVELS.filter((L) => p.wins[L.n - 1] > 0).map((L) => L.name).join("、") : "还没有赢过" });
	for (const L of LEVELS) box.appendChild(App.levelDot(L.n, p.wins[L.n - 1] > 0));
	return box;
};
App.deckTop = function (deckId) { return core.progress(deckId).top; };

// a compact deck row used on the home screen and in pickers
function deckChip(id, label, onPick, marks) {
	const d = core.listDecks().find((x) => x.id === Number(id));
	const el = h("button", { type: "button", class: "deck-chip" + (marks && d && App.deckTop(d.id) ? " top" + App.deckTop(d.id) : ""), onclick: onPick },
		h("span", { class: "deck-chip-label", text: label }),
		h("span", { class: "deck-chip-name", text: d ? d.name : "选择卡组" }),
		h("span", { class: "deck-chip-sub" }, d ? (d.kind === "precon" ? "预组" : (d.kind === "user" ? "我的卡组" : "环境卡组")) + " · " + d.total + " 张" : "", marks && d ? App.deckMarks(d.id) : null),
		icon("swap"));
	return el;
}
App.deckChip = deckChip;

// ------------------------------------------------------------------ home
App.views.home = function () {
	const prefs = core.prefs();
	const main = page("牌桌", { sub: "个人练牌 · 和电脑对手打" });
	const body = main.body;
	const saved = App.savedMatch ? App.savedMatch() : null;
	if (saved) {
		body.appendChild(h("section", { class: "panel panel-accent" },
			h("div", { class: "panel-row" },
				h("div", null, h("h2", { text: "有一局还没打完" }), h("p", { class: "muted", text: deckName(saved.playerDeck) + "  对  " + deckName(saved.aiDeck) })),
				h("div", { class: "btn-col" },
					h("button", { type: "button", class: "btn btn-primary", onclick: function () { App.resumeMatch(); } }, icon("play"), "继续"),
					h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { App.confirm("放弃这一局？不会记入战绩。", "放弃", true).then(function (ok) { if (ok) { App.dropSavedMatch(); render(); } }); } }, "放弃")))));
	}
	const lesson = App.tutorCard && App.tutor ? App.tutor.status() : null;
	const newHere = !!lesson && !lesson.done && !lesson.skip && !lesson.going && !saved && !core.records().length;
	if (lesson && (newHere || lesson.going)) body.appendChild(App.tutorCard(newHere ? "first" : "home", render));
	const all = core.listDecks();
	const has = (id) => all.some((d) => d.id === Number(id));
	let me = has(prefs.lastPlayerDeck) ? prefs.lastPlayerDeck : 9900005;
	let ai = prefs.lastAiDeck === 0 || has(prefs.lastAiDeck) ? prefs.lastAiDeck : 9900001;
	const start = h("section", { class: "panel" }, h("h2", { text: "开一局" }));
	const meChip = deckChip(me, "我用", function () { App.pickDeck({ title: "选择我的卡组", current: me }).then(function (id) { if (id != null) { core.setPrefs({ lastPlayerDeck: id }); render(); } }); }, true);
	const aiChip = ai === 0
		? h("button", { type: "button", class: "deck-chip", onclick: pickAi }, h("span", { class: "deck-chip-label", text: "对手" }), h("span", { class: "deck-chip-name", text: "随机一副" }), h("span", { class: "deck-chip-sub", text: "每局从全部卡组里随机" }), icon("swap"))
		: deckChip(ai, "对手", pickAi);
	function pickAi() { App.pickDeck({ title: "选择对手的卡组", current: ai, random: true }).then(function (id) { if (id != null) { core.setPrefs({ lastAiDeck: id }); render(); } }); }
	start.appendChild(h("div", { class: "chips" }, meChip, aiChip));
	const firstSel = h("div", { class: "seg", role: "radiogroup", "aria-label": "先后攻" });
	const firstNow = prefs.first || "coin";
	for (const opt of [["coin", "投硬币"], ["me", "我先攻"], ["ai", "对手先攻"]]) {
		firstSel.appendChild(h("button", { type: "button", class: "seg-item" + (opt[0] === firstNow ? " on" : ""), role: "radio", "aria-checked": opt[0] === firstNow ? "true" : "false", onclick: function () { core.setPrefs({ first: opt[0] }); render(); } }, opt[1]));
	}
	start.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: "先后攻" }), firstSel));
	const levelNow = core.levelOf(prefs.level);
	const levelSel = h("div", { class: "seg seg-lv", role: "radiogroup", "aria-label": "电脑水平" });
	for (const L of LEVELS) {
		levelSel.appendChild(h("button", { type: "button", class: "seg-item lv" + L.n + (L.n === levelNow ? " on" : ""), role: "radio", "aria-checked": L.n === levelNow ? "true" : "false", "aria-label": L.name + "（" + L.word + "）", onclick: function () { core.setPrefs({ level: L.n }); render(); } }, App.levelDot(L.n), L.name));
	}
	start.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: "电脑水平" }), levelSel));
	start.appendChild(h("p", { class: "muted small lv-note" }, h("b", { class: "lv-word lv" + levelNow, text: App.levelInfo(levelNow).word }), App.levelInfo(levelNow).note + (ai !== 0 ? " 对手这副用" + App.pilotLabel(ai) + "。" : "")));
	// the background the table will wear in this match (the deck's own, or the one for every match)
	if (App.mat) {
		const m = core.matOf(me);
		start.appendChild(h("div", { class: "field" }, h("span", { class: "field-label", text: "牌桌背景" }),
			h("button", { type: "button", class: "mat-chip", "aria-label": "牌桌背景：" + App.mat.nameOf(m.id), onclick: function () { App.matPicker({ deck: me, onClose: function (why) { if (why !== "all") render(); } }); } },
				App.mat.thumb(m.id, 28, 28), h("span", { class: "mat-chip-name", text: App.mat.nameOf(m.id) }), m.own ? h("small", { text: "这副卡组单独配的" }) : null, icon("swap"))));
	}
	const wonHere = core.progress(me).wins[levelNow - 1] > 0;
	start.appendChild(h("p", { class: "muted small" }, "用「" + deckName(me) + "」赢下这一档，这副卡组就点亮", App.levelChip(levelNow), wonHere ? "（已经点亮）" : ""));
	start.appendChild(h("button", { type: "button", class: "btn btn-primary btn-big", onclick: function () {
		const go = function () { App.startMatch({ playerDeck: me, aiDeck: ai, first: firstNow, level: levelNow }); };
		if (saved) App.confirm("开新的一局会放弃还没打完的那一局。", "开新局", true).then(function (ok) { if (ok) go(); }); else go();
	} }, icon("play"), "开始对战"));
	body.appendChild(start);
	if (lesson && !newHere && !lesson.going) body.appendChild(App.tutorCard("home", render));

	const recs = core.records().slice(0, 5);
	const recPanel = h("section", { class: "panel" }, h("div", { class: "panel-row" }, h("h2", { text: "最近的对局" }), recs.length ? h("a", { class: "link", href: "#/records", text: "全部战绩" }) : null));
	if (!recs.length) recPanel.appendChild(h("p", { class: "muted", text: "还没有打过。预组卡组都已经放在「卡组」里，可以直接用。" }));
	else recPanel.appendChild(recordList(recs));
	body.appendChild(recPanel);
	body.appendChild(h("p", { class: "fine", text: "非官方的个人练习工具，和宝可梦公司、任天堂、Creatures、GAME FREAK 没有关系。卡图在运行时从公开数据集载入，不随工具分发。" }));
	return main;
};
function recordList(recs) {
	const ul = h("ul", { class: "rec-list" });
	for (const r of recs) {
		ul.appendChild(h("li", { class: "rec " + (r.win ? "win" : "lose") },
			h("span", { class: "rec-res", text: r.win ? "胜" : "负" }),
			h("span", { class: "rec-main" }, h("b", { text: r.meName }), h("i", { text: " 对 " }), h("span", { text: r.aiName })),
			h("span", { class: "rec-sub" }, App.levelChip(core.recordLevel(r)), fmtDate(r.t) + " · " + r.turns + " 回合" + (r.reason ? " · " + r.reason : ""))));
	}
	return ul;
}

// ------------------------------------------------------------------ records
App.views.records = function () {
	const recs = core.records();
	const main = page("战绩", { sub: recs.length ? "共 " + recs.length + " 局" : "" });
	const body = main.body;
	if (!recs.length) { body.appendChild(h("section", { class: "panel" }, h("p", { class: "muted", text: "打完一局后，结果会记在这里。" }))); return main; }
	const wins = recs.filter((r) => r.win).length;
	body.appendChild(h("section", { class: "panel stats" },
		h("div", { class: "stat" }, h("b", { text: String(recs.length) }), h("span", { text: "对局" })),
		h("div", { class: "stat" }, h("b", { text: String(wins) }), h("span", { text: "胜" })),
		h("div", { class: "stat" }, h("b", { text: String(recs.length - wins) }), h("span", { text: "负" })),
		h("div", { class: "stat" }, h("b", { text: Math.round(wins / recs.length * 100) + "%" }), h("span", { text: "胜率" }))));
	const lvTable = h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", { text: "对手水平" }), h("th", { class: "num", text: "局" }), h("th", { class: "num", text: "胜" }), h("th", { class: "num", text: "胜率" }))));
	const lvBody = h("tbody");
	for (const L of LEVELS) {
		const mine = recs.filter((r) => core.recordLevel(r) === L.n), w = mine.filter((r) => r.win).length;
		lvBody.appendChild(h("tr", null, h("td", null, App.levelChip(L.n, L.name + " · " + L.word)), h("td", { class: "num", text: String(mine.length) }), h("td", { class: "num", text: String(w) }), h("td", { class: "num", text: mine.length ? Math.round(w / mine.length * 100) + "%" : "—" })));
	}
	lvTable.appendChild(lvBody);
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: "按对手水平" }), h("div", { class: "tbl-wrap" }, lvTable)));
	const by = new Map();
	for (const r of recs) { const k = r.meName; const e = by.get(k) || { n: 0, w: 0, id: Number(r.me) }; e.n++; if (r.win) e.w++; by.set(k, e); }
	const table = h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", { text: "我用的卡组" }), h("th", { text: "点亮" }), h("th", { class: "num", text: "局" }), h("th", { class: "num", text: "胜" }), h("th", { class: "num", text: "胜率" }))));
	const tb = h("tbody");
	for (const [k, e] of Array.from(by.entries()).sort((a, b) => b[1].n - a[1].n)) tb.appendChild(h("tr", null, h("td", { text: k }), h("td", null, App.deckMarks(e.id)), h("td", { class: "num", text: String(e.n) }), h("td", { class: "num", text: String(e.w) }), h("td", { class: "num", text: Math.round(e.w / e.n * 100) + "%" })));
	table.appendChild(tb);
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: "按卡组" }), h("div", { class: "tbl-wrap" }, table), h("p", { class: "muted small", text: "四个圆点是这副卡组赢过的档次：白、绿、紫、金。清空战绩不会熄灭已经点亮的颜色。" })));
	body.appendChild(h("section", { class: "panel" }, h("div", { class: "panel-row" }, h("h2", { text: "全部对局" }),
		h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { App.confirm("清空全部战绩？这一步不能撤销。", "清空", true).then(function (ok) { if (ok) { core.store.set("records", []); render(); } }); } }, "清空")), recordList(recs)));
	return main;
};

// ------------------------------------------------------------------ settings
App.views.settings = function () {
	const prefs = core.prefs();
	const main = page("设置");
	const body = main.body;
	function toggle(label, sub, key, onChange) {
		const input = h("input", { type: "checkbox", class: "switch", checked: prefs[key] ? true : null });
		input.addEventListener("change", function () { const p = {}; p[key] = input.checked; core.setPrefs(p); if (onChange) onChange(input.checked); });
		return h("label", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: label }), sub ? h("small", { text: sub }) : null), input);
	}
	function seg(label, key, options, sub) {
		const box = h("div", { class: "seg" });
		for (const o of options) box.appendChild(h("button", { type: "button", class: "seg-item" + (prefs[key] === o[0] ? " on" : ""), onclick: function () { const p = {}; p[key] = o[0]; core.setPrefs(p); render(); } }, o[1]));
		return h("div", { class: "row row-stack" }, h("span", { class: "row-text" }, h("b", { text: label }), sub ? h("small", { text: sub }) : null), box);
	}
	if (App.tutorCard) body.appendChild(App.tutorCard("settings", render));
	if (App.look) {
		const lookRow = h("div", { class: "look-row" });
		const fillLook = function () {
			clear(lookRow);
			const c = core.theme();
			lookRow.appendChild(App.look.thumb(c.mode, c, 45, 54));
			lookRow.appendChild(h("span", { class: "row-text" }, h("b", { text: App.look.nameOf(c) }), h("small", { text: "整个工具的底色和文字颜色，对战画面也跟着变。" })));
			lookRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "look", onclick: function () { App.lookPicker({ onClose: fillLook }); } }, icon("drop"), "选择"));
		};
		fillLook();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: "配色" }), lookRow,
			h("p", { class: "muted small", text: "现成的有浅色、米色、浅灰、深色（原来的样子）、纯黑，也可以跟随手机的浅色 / 深色模式；还可以自己挑一个背景色和一个强调色，文字、面板、边框会自动配成看得清的。" })));
	}
	if (App.mat) {
		const matRow = h("div", { class: "mat-row" });
		const fillMat = function () {
			clear(matRow);
			const id = core.matOf(null).id, size = App.mat.thumbSize(54);
			matRow.appendChild(App.mat.thumb(id, size[0], size[1]));
			matRow.appendChild(h("span", { class: "row-text" }, h("b", { text: App.mat.nameOf(id) }), h("small", { text: "每一局都用它，除非那副卡组单独配了一张。" })));
			matRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.matPicker({ onClose: fillMat }); } }, icon("image"), "选择"));
		};
		fillMat();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: "牌桌背景" }), matRow,
			h("p", { class: "muted small", text: "对战时铺在整个牌桌下面。自带的有按属性配色的和纯色的；也可以上传自己的图片（最多 " + core.MAT_MAX + " 张，只存在这台设备上），能拖动、缩放、旋转，调暗和模糊。每副卡组还可以在卡组页里单独配一张。" })));
	}
	if (App.inspect) {
		const backRow = h("div", { class: "mat-row back-row" });
		const fillBack = function () {
			clear(backRow);
			backRow.appendChild(App.inspect.thumb(App.inspect.ownBack(), 40));
			backRow.appendChild(h("span", { class: "row-text" }, h("b", { text: "卡背：" + App.inspect.nameOf() }), h("small", { text: "把卡牌翻过来时看到的那一面。" })));
			backRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "back", onclick: function () { App.inspect.backPicker({ onClose: fillBack }); } }, icon("image"), "选择"));
		};
		fillBack();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: "立体检视" }), backRow,
			h("p", { class: "muted small", text: "看一张卡的详情时点那张大图，这张卡会单独放大：按住拖动可以转动它、翻到背面，表面的光跟着动，高罕卡带闪光；手机上还能打开「跟随手机」，晃手机卡牌也跟着动。卡背默认是这个工具自己画的，也可以换成自己上传的一张图片（只存在这台设备上）。" })));
	}
	const imgPanel = h("section", { class: "panel" }, h("h2", { text: "卡图" }),
		toggle("显示卡图", "运行时从公开的简体中文卡牌数据集载入（每张约 0.3 MB）。关掉就只显示文字卡面，省流量。", "images", function () { App.dropImages(); }));
	const urlInput = h("input", { type: "url", class: "input", value: prefs.imgBase, inputmode: "url", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "卡图地址前缀" });
	imgPanel.appendChild(h("div", { class: "row row-stack" }, h("span", { class: "row-text" }, h("b", { text: "卡图地址前缀" }), h("small", { text: "一般不用改。如果你有同样目录结构的镜像，可以换成它。" })),
		h("div", { class: "input-row" }, urlInput,
			h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () {
				let v = urlInput.value.trim();
				if (!/^https:\/\/[A-Za-z0-9.\-]+\/[^\s"'<>]*$/.test(v)) { App.toast("地址要以 https:// 开头", 2600, "bad"); return; }
				if (!v.endsWith("/")) v += "/";
				core.setPrefs({ imgBase: v }); App.dropImages(); App.toast("已保存"); render();
			} }, "保存"),
			h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { core.setPrefs({ imgBase: core.DEFAULT_IMG_BASE }); App.dropImages(); render(); } }, "恢复默认"))));
	imgPanel.appendChild(h("div", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: "已存到本机的卡图" }), h("small", { id: "img-cache-info", text: "看过的卡图会存下来，离线也能显示。" })),
		h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () {
			if (!window.caches) { App.toast("这个浏览器不支持"); return; }
			caches.delete("ptcgtable-img").then(function () { App.dropImages(); App.toast("已清空"); });
		} }, "清空")));
	body.appendChild(imgPanel);
	if (window.caches) {
		caches.open("ptcgtable-img").then(function (c) { return c.keys(); }).then(function (keys) {
			const el = document.getElementById("img-cache-info");
			if (el) el.textContent = keys.length ? "现在存了 " + keys.length + " 张（约 " + Math.round(keys.length * 0.34) + " MB），离线也能显示；最多保留 300 张。" : "看过的卡图会存下来，离线也能显示；最多保留 300 张。";
		}).catch(function () { /* not available */ });
	}

	const animInput = h("input", { type: "checkbox", class: "switch", checked: App.animOn() ? true : null });
	animInput.addEventListener("change", function () { core.setPrefs({ anim: animInput.checked }); });
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: "对战" }),
		h("label", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: "动画" }), h("small", { text: "对手出的牌先在中间放大亮一下，再飞到它去的位置；攻击、伤害、昏厥、抽牌、拿奖赏卡都有动作。对手回合里点一下牌桌，可以跳过正在播的这一段。" })), animInput),
		seg("对手出牌和动画的速度", "aiSpeed", [[0, "慢"], [1, "正常"], [2, "快"]]),
		toggle("结束回合前先确认", "还能用招式却点了「结束回合」时，会多问一句。", "confirmEnd"),
		toggle("轮到我时震动提示", "仅部分安卓浏览器支持。", "vibrate")));

	const dataPanel = h("section", { class: "panel" }, h("h2", { text: "数据与备份" }),
		h("p", { class: "muted small", text: "我的卡组、每张卡挑的版本、战绩、点亮的颜色、牌桌背景和卡背都只存在这台设备的浏览器里" + (core.store.persistent ? "。" : "（当前浏览器不允许保存，关掉页面就会丢）。") + "换手机或清浏览器数据之前，先导出一份备份。" }));
	dataPanel.appendChild(h("div", { class: "btn-row" },
		h("button", { type: "button", class: "btn btn-plain", onclick: exportBackup }, "导出备份"),
		h("button", { type: "button", class: "btn btn-plain", onclick: importBackup }, "导入备份"),
		h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
			App.confirm("熄灭所有卡组已经点亮的颜色？战绩不受影响。这一步不能撤销。", "全部熄灭", true).then(function (ok) { if (ok) { core.clearProgress(); App.toast("已熄灭"); render(); } });
		} }, "熄灭全部颜色"),
		h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
			App.confirm("删除这台设备上的全部数据：我的卡组、挑好的卡面、战绩、点亮的颜色、牌桌背景（连同上传的图片）、上传的卡背图片和设置（配色也回到原来的深色）。预组和环境卡组不受影响。", "全部删除", true).then(function (ok) { if (ok) { core.clearAll(); if (App.mat) App.mat.wipe(); if (App.inspect) App.inspect.reset(); if (App.tutor) App.tutor.reset(); if (App.look) App.look.apply(); App.dropSavedMatch(); App.toast("已删除"); render(); } });
		} }, "清除全部数据")));
	body.appendChild(dataPanel);

	body.appendChild(h("section", { class: "panel about" }, h("h2", { text: "关于" }),
		h("p", { text: "牌桌 " + App.version + " · 个人自用的对战练习工具。" }),
		h("p", { class: "muted small", text: "规则引擎、卡牌效果和电脑对手移植自开源项目 PtcgDeckAgent（Apache-2.0），界面为本工具另行制作。卡牌文字数据来自该项目；各版本卡图与编号信息来自公开的简体中文卡牌数据集，仅在运行时载入，不随工具分发，仅供个人学习使用。" }),
		h("p", { class: "muted small", text: "本工具为非官方的爱好者作品，与宝可梦公司、任天堂、Creatures、GAME FREAK 无关，卡牌名称与图像的权利归各自权利人所有。" }),
		h("p", { class: "muted small", text: "收录：" + Object.keys(core.data.cards).length + " 张卡" + (core.data.meta.auto ? "（开源项目实现的 " + core.data.meta.auto.base_cards + " 张，按官方卡表补录的宝可梦 " + core.data.meta.auto.count + " 张）" : "") + "，" + core.listDecks().length + " 副卡组，" + core.data.meta.stats.prints + " 个卡面版本。" })));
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
	let fileText = text, file = null, ready = !pics && !ownBack;
	const makeFile = function () { try { file = new File([fileText], name, { type: "application/json" }); } catch (e) { file = null; } };
	const area = h("textarea", { class: "input area", readonly: true, rows: "6" });
	area.value = text;
	const buttons = function () {
		return [
			{ label: "复制文字", kind: "plain", onClick: function () { area.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { App.toast("已复制"); }, function () { if (ok) App.toast("已复制"); }); else App.toast(ok ? "已复制" : "请手动长按全选复制"); } },
			{ label: ready ? "保存为文件" : "正在准备文件…", kind: "primary", grow: true, disabled: !ready, onClick: function () {
				if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: "牌桌备份" }).catch(function () { /* cancelled */ }); return; }
				const url = URL.createObjectURL(new Blob([fileText], { type: "application/json" }));
				const a = h("a", { href: url, download: name });
				document.body.appendChild(a); a.click(); a.remove();
				setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
			} },
		];
	};
	const s = App.sheet({ title: "导出备份", body: [h("p", { class: "muted", text: "把这份备份存到「文件」或发给自己。导入时选这个文件，或把下面的文字整段粘贴回来。" }),
		pics ? h("p", { class: "muted small backup-pics", text: "你上传的 " + pics + " 张背景图" + (ownBack ? "和卡背图片" : "") + "只放在文件里；下面的文字里没有图片，用文字恢复时那几张图要重新上传。" })
			: (ownBack ? h("p", { class: "muted small backup-pics", text: "你上传的卡背图片只放在文件里；下面的文字里没有图片，用文字恢复时那张图要重新上传。" }) : null), area], buttons: buttons() });
	if (ready) makeFile();
	else Promise.all([pics ? App.mat.backupImages().catch(function () { return null; }) : null, ownBack ? App.inspect.backupImage() : ""]).then(function (got) {
		const more = {};
		if (got[0]) more.matImages = got[0];
		if (got[1]) more.backImage = got[1];
		fileText = JSON.stringify(Object.assign({}, base, more));
	}, function () { /* the file then carries no pictures */ }).then(function () { ready = true; makeFile(); if (!s.closed) s.setButtons(buttons()); });
	return s;
}
function importBackup() {
	const fileInput = h("input", { type: "file", accept: "application/json,.json,text/plain", class: "file" });
	const area = h("textarea", { class: "input area", rows: "5", placeholder: "或者把备份文字粘贴到这里" });
	const replace = h("input", { type: "checkbox", class: "switch" });
	const note = h("p", { class: "muted small", hidden: true });
	let big = null;                                    // a file with pictures in it is not put into the text box: too long to show
	fileInput.addEventListener("change", function () {
		const f = fileInput.files && fileInput.files[0];
		if (!f) return;
		if (f.size > 24 * 1024 * 1024) { App.toast("文件太大，不像是备份", 2600, "bad"); return; }
		const rd = new FileReader();
		rd.onload = function () {
			const t = String(rd.result || "");
			if (t.length > 300000) { big = t; area.value = ""; area.hidden = true; note.hidden = false; note.textContent = "已读入文件「" + f.name + "」（" + (t.length / 1048576).toFixed(1) + " MB，带图片）。"; }
			else { big = null; area.hidden = false; note.hidden = true; area.value = t; }
		};
		rd.readAsText(f);
	});
	App.sheet({ title: "导入备份", body: [fileInput, note, area, h("label", { class: "row" }, h("span", { class: "row-text" }, h("b", { text: "先清掉现有数据再导入" }), h("small", { text: "不勾：和现有的卡组、战绩合并。" })), replace)],
		buttons: [{ label: "导入", kind: "primary", grow: true, onClick: function (s) {
			let obj;
			try { obj = JSON.parse(big == null ? area.value : big); } catch (e) { App.toast("这不是有效的备份文字", 2600, "bad"); return; }
			const mode = replace.checked ? "replace" : "merge";
			let r;
			try { r = core.importBackup(obj, mode); } catch (e) { App.toast(String(e.message || e), 3000, "bad"); return; }
			if (App.look) App.look.apply();                       // a backup that replaces the settings brings its look along
			s.close();
			const tell = function (back) {
				const here = new Set(core.mats().imgs.map(function (im) { return im.id; }));
				const n = obj.matImages && typeof obj.matImages === "object" ? Object.keys(obj.matImages).filter(function (id) { return here.has(id); }).length : 0;
				App.toast("已导入 " + r.decks + " 副卡组、" + r.records + " 条战绩" + (r.notes ? "、" + r.notes + " 份卡组笔记" : "") + (n ? "、" + n + " 张背景图" : "") + (back === true && r.back ? "、卡背图片" : ""), 3000);
				render();
			};
			// The player's pictures are put back after the rest (they are opened and saved one by one): the backgrounds
			// of the table first, then the back of the cards - replacing empties the place both are kept in.
			const backToo = function () { if (App.inspect) App.inspect.restoreImage(obj).then(tell, function () { tell(false); }); else tell(false); };
			if (App.mat) App.mat.restoreImages(obj, mode).then(backToo, backToo); else backToo();
		} }] });
}

// ------------------------------------------------------------------ start
App.offerUpdate = function (apply) {
	const t = App.toast("有新版本，点这里更新", 15000, "act");
	t.dataset.keep = "1";
	t.addEventListener("click", function () { apply(); });
};
App.start = function (o) {
	App.GD = o.GD; App.PTCG = o.PTCG; App.version = o.version;
	let storage = null;
	try { storage = window.localStorage; } catch (e) { storage = null; }
	core = App.core = o.PTCG.create({ GD: o.GD, data: o.data, storage: storage });
	shown = core.zhText;
	if (App.initTheme) App.initTheme(core);
	if (App.initDecks) App.initDecks(core);
	if (App.initGuide) App.initGuide(core, o.data.guides);
	if (App.initMat) App.initMat(core);
	if (App.initInspect) App.initInspect(core);
	if (App.initTutor) App.initTutor(core);
	if (App.initBattle) App.initBattle(core);
	const p = core.prefs();
	if (p.confirmEnd === undefined) core.setPrefs({ confirmEnd: true });
	render();
	if (window.__ptcgUpdate) { App.offerUpdate(window.__ptcgUpdate); window.__ptcgUpdate = null; }
	// ask the browser not to throw this site's data away when the device runs low on space (best effort)
	try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* fine */ }); } catch (e) { /* fine */ }
};
})();
