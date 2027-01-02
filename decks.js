// 牌桌 · decks: library, deck detail, per-copy printing picker, deck picker, simple deck editor.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon;
let core = null;
App.initDecks = function (c) { core = c; };

const KIND_LABEL = { precon: T("预组"), meta: T("环境卡组"), user: T("我的卡组") };
const GROUPS = [["Pokemon", T("宝可梦")], ["Trainer", T("训练家")], ["Energy", T("能量")]];
function groupOf(type) { return type === "Pokemon" ? "Pokemon" : (String(type).indexOf("Energy") >= 0 ? "Energy" : "Trainer"); }
const TRAINER_ORDER = { Supporter: 0, Item: 1, Tool: 2, Stadium: 3 };

function decksOf(kind) {
	const list = core.listDecks().filter((d) => d.kind === kind);
	if (kind === "meta") list.sort((a, b) => (b.env || "").localeCompare(a.env || "", "zh") || a.name.localeCompare(b.name, "zh"));
	if (kind === "user") list.sort((a, b) => b.id - a.id);
	return list;
}
// the card that stands for a deck in lists
function coverOf(id) {
	const d = core.deckJson(id);
	if (!d) return null;
	let best = null, bestScore = -1;
	for (const e of core.deckEntries(id)) {
		const c = e.card;
		if (!c || c.card_type !== "Pokemon") continue;
		// (the deck's name is Chinese whatever the language, so it is the card's Chinese name that is looked for in it)
		const score = (String(d.deck_name || "").indexOf(c.zh_name || c.name) >= 0 ? 2000 : 0) + (c.mechanic ? 300 : 0) + (c.stage === "Stage 2" ? 120 : (c.stage === "Stage 1" ? 60 : 0)) + (Number(c.hp) || 0);
		if (score > bestScore) { bestScore = score; best = e; }
	}
	return best;
}
// The cards that stand for a deck when it is shown as a fan (2.1.0): its best Pokémon - each name once - the very
// best first. (The order is the cover's: the Pokémon the deck is named after, then the ones with a rule box, the
// higher stages, the more HP.)
function fanOf(id, n) {
	const d = core.deckJson(id), out = [], seen = new Set();
	if (!d) return out;
	const score = function (c) { return (String(d.deck_name || "").indexOf(c.zh_name || c.name) >= 0 ? 2000 : 0) + (c.mechanic ? 300 : 0) + (c.stage === "Stage 2" ? 120 : (c.stage === "Stage 1" ? 60 : 0)) + (Number(c.hp) || 0); };
	const list = core.deckEntries(id).filter(function (e) { return e.card && e.card.card_type === "Pokemon"; }).sort(function (a, b) { return score(b.card) - score(a.card); });
	for (const e of list) { if (seen.has(e.card.name)) continue; seen.add(e.card.name); out.push(e); if (out.length >= n) break; }
	return out;
}
// The fans of a long list are made as they come near the screen, and each asks for one picture only - that of the
// card in front; the two behind it show their written faces (a list may have more than a hundred decks).
let fanWatch = null;
function lazyFan(box, id, key) {
	const make = function (el) { if (!el.firstChild) el.appendChild(App.deckFan(Number(el.dataset.fan), { key: el.dataset.fanKey, pics: "front", own: el.dataset.fanKey !== "lib" })); };
	box.dataset.fan = String(id); box.dataset.fanKey = key || "fan";
	if (typeof IntersectionObserver !== "function") { make(box); return; }
	if (!fanWatch) fanWatch = new IntersectionObserver(function (list) { for (const e of list) if (e.isIntersecting) { fanWatch.unobserve(e.target); make(e.target); } }, { rootMargin: "500px" });
	fanWatch.observe(box);
}
// o: { size: "s" | "m" (the size its text faces are written for), deal: the fan opens as it appears, key,
//      pics: which of its cards carry a picture - "all" (where one deck is on stage: three pictures),
//            "front" (in a list of decks: the card in front only - one picture for a deck, as the lists always
//            asked for, not three), or "mirror" (the page shows these very cards as well - in the list of the
//            deck's cards, or in another fan of the same deck: this fan shows drawings of those pictures and asks
//            for none itself),
//      own: the fan keeps its pictures to itself (a list in a panel over a page that shows the same deck); else
//           they are the deck's pictures - the ones its page and its other fans hold, so that going from one to
//           the other asks for nothing again }
App.deckFan = function (id, o) {
	o = o || {};
	const list = fanOf(id, 3), pics = o.pics || "all";
	const el = h("span", { class: "fan fan-" + Math.max(1, list.length) + (o.deal && App.animOn() ? " deal" : ""), "aria-hidden": "true" });
	// drawn from the back to the front: the second best on the left, the third on the right, the best in the middle
	const order = list.length >= 3 ? [list[1], list[2], list[0]] : (list.length === 2 ? [list[1], list[0]] : list);
	for (const e of order) el.appendChild(App.cardEl({ uid: e.uid, print: core.skinsFor(id, e.uid, 1)[0] },
		{ size: o.size || "s", key: (o.key || "fan") + id, noImg: pics === "front" && e !== list[0], mirror: pics === "mirror" ? "deck" + id : "", shared: o.own ? "" : "deck" + id }));
	if (!list.length) el.appendChild(App.cardBack(o.size || "s"));
	return el;
};
function keyNames(id, n) {
	const names = [];
	const list = core.deckEntries(id).filter((e) => e.card && e.card.card_type === "Pokemon").sort((a, b) => ((b.card.mechanic ? 1000 : 0) + (Number(b.card.hp) || 0)) - ((a.card.mechanic ? 1000 : 0) + (Number(a.card.hp) || 0)));
	for (const e of list) { if (names.indexOf(e.card.name) < 0) names.push(e.card.name); if (names.length >= n) break; }
	return names;
}
function deckRow(d, onPick, opts) {
	opts = opts || {};
	const pc = core.precon(d.id);
	const sub = pc ? (core.zhText(pc.product) + " · " + pc.date) : (d.kind === "user" ? T("我的卡组 · {0} 张", d.total) : keyNames(d.id, 3).join(" / "));
	// the colours belong to the deck the player uses, so the list for choosing the opponent's deck leaves them out
	const top = opts.pilot ? 0 : App.deckTop(d.id);
	const row = h("button", { type: "button", class: "deck-row" + (opts.tile ? " deck-tile" : "") + (opts.current ? " on" : "") + (top ? " top" + top : ""), onclick: function () { onPick(d.id); } });
	if (opts.cover) {
		// (2.1.0) the deck's fan, on a ground of the colour of its best Pokémon's type; made when it comes near the screen
		const cv = coverOf(d.id);
		const art = h("span", { class: "deck-cover " + (cv && cv.card ? App.typeClass(cv.card) : "") });
		lazyFan(art, d.id, opts.tile ? "lib" : "row");
		row.appendChild(art);
	}
	row.appendChild(h("span", { class: "deck-row-main" },
		h("b", { text: d.name }),
		h("small", { text: sub }),
		h("span", { class: "deck-row-tags" },
			h("i", { text: T("宝 {0}", d.pokemon) }), h("i", { text: T("训 {0}", d.trainer) }), h("i", { text: T("能 {0}", d.energy) }),
			d.total !== 60 ? h("i", { class: "bad", text: T("{0} 张", d.total) }) : null,
			opts.pilot ? h("i", { class: "pilot", text: T("电脑：{0}", App.pilotLabel(d.id)) }) : App.deckMarks(d.id))));
	row.appendChild(icon("back", "fwd"));
	return row;
}

// ------------------------------------------------------------------ library
App.views.decks = function (args) {
	const tab = ["precon", "meta", "user"].indexOf(args[0]) >= 0 ? args[0] : "precon";
	const main = App.page(T("卡组¦页面名"), { actions: h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: newDeck }, icon("plus"), T("新建")) });
	const body = main.body;
	const counts = { precon: decksOf("precon").length, meta: decksOf("meta").length, user: decksOf("user").length };
	const tabs = h("div", { class: "tabs", role: "tablist" });
	for (const k of ["precon", "meta", "user"]) tabs.appendChild(h("a", { class: "tab" + (k === tab ? " on" : ""), role: "tab", "aria-selected": k === tab ? "true" : "false", href: "#/decks/" + k }, KIND_LABEL[k], h("i", { text: String(counts[k]) })));
	body.appendChild(tabs);
	const listBox = h("div", { class: "deck-list deck-grid" });
	function fill(q) {
		App.clear(listBox);
		q = (q || "").trim().toLowerCase();
		let list = decksOf(tab);
		if (q) list = list.filter((d) => d.name.toLowerCase().indexOf(q) >= 0 || keyNames(d.id, 6).join(" ").toLowerCase().indexOf(q) >= 0);
		if (!list.length) {
			listBox.appendChild(h("p", { class: "muted pad", text: tab === "user" ? (q ? T("没有找到。") : T("还没有自己的卡组。可以打开任意一副卡组，点「复制为我的卡组」再改。")) : T("没有找到。") }));
			return;
		}
		for (const d of list) listBox.appendChild(deckRow(d, function (id) { App.go("deck/" + id); }, { cover: true, tile: true }));
	}
	if (tab === "meta") {
		const input = h("input", { type: "search", class: "input", placeholder: T("搜索卡组或宝可梦名字"), "aria-label": T("搜索卡组"), autocapitalize: "off", autocorrect: "off" });
		input.addEventListener("input", function () { fill(input.value); });
		body.appendChild(h("div", { class: "search" }, icon("search"), input));
		body.appendChild(h("p", { class: "muted small pad-x", text: T("这些是开源项目自带的环境卡组（数字是环境版本），电脑对手对其中大部分有专门的打法。") }));
	}
	if (tab === "precon") body.appendChild(h("p", { class: "muted small pad-x", text: T("简体中文版的预组产品，按官方卡表收录，卡面默认用产品里的版本。") }));
	fill("");
	body.appendChild(listBox);
	return main;
};
function newDeck() {
	const input = h("input", { type: "text", class: "input", maxlength: "40", placeholder: T("卡组名字"), value: T("我的卡组") });
	App.sheet({ title: T("新建卡组"), body: [h("p", { class: "muted", text: T("新建一副空卡组，然后往里加卡。想从现成的卡组改起，可以打开那副卡组后点「复制为我的卡组」。") }), input],
		buttons: [{ label: T("新建"), kind: "primary", grow: true, onClick: function (s) {
			const name = input.value.trim() || T("我的卡组");
			const id = core.saveUserDeck({ id: core.nextUserDeckId(), deck_name: name, cards: [], deck_code: "", import_date: new Date().toISOString().slice(0, 19), source_url: "", strategy: "", variant_name: "" });
			s.close(); App.go("edit/" + id);
		} }] });
}

// ------------------------------------------------------------------ deck picker (sheet)
App.pickDeck = function (o) {
	return new Promise(function (resolve) {
		let tab = "precon", picked = false;
		const cur = core.listDecks().find((d) => d.id === Number(o.current));
		if (cur) tab = cur.kind;
		const tabs = h("div", { class: "tabs" });
		const input = h("input", { type: "search", class: "input", placeholder: T("搜索"), "aria-label": T("搜索卡组"), autocapitalize: "off", autocorrect: "off" });
		const listBox = h("div", { class: "deck-list" });
		function fill() {
			App.clear(tabs);
			for (const k of ["precon", "meta", "user"]) tabs.appendChild(h("button", { type: "button", class: "tab" + (k === tab ? " on" : ""), onclick: function () { tab = k; fill(); } }, KIND_LABEL[k], h("i", { text: String(decksOf(k).length) })));
			App.clear(listBox);
			const q = input.value.trim().toLowerCase();
			let list = decksOf(tab);
			if (q) list = list.filter((d) => d.name.toLowerCase().indexOf(q) >= 0 || keyNames(d.id, 6).join(" ").toLowerCase().indexOf(q) >= 0);
			if (o.random && !q) listBox.appendChild(h("button", { type: "button", class: "deck-row" + (o.current === 0 ? " on" : ""), onclick: function () { choose(0); } }, h("span", { class: "deck-cover dice" }, icon("dice")), h("span", { class: "deck-row-main" }, h("b", { text: T("随机一副") }), h("small", { text: T("每局从全部卡组里随机挑") })), icon("back", "fwd")));
			if (!list.length) listBox.appendChild(h("p", { class: "muted pad", text: tab === "user" ? T("还没有自己的卡组。") : T("没有找到。") }));
			for (const d of list) {
				if (!o.allowInvalid && d.total !== 60) { const row = deckRow(d, function () { App.toast(T("这副卡组不是 60 张，还不能用来对战"), 2600, "bad"); }, { current: d.id === Number(o.current), pilot: !!o.random, cover: true }); row.classList.add("dim"); listBox.appendChild(row); continue; }
				listBox.appendChild(deckRow(d, choose, { current: d.id === Number(o.current), pilot: !!o.random, cover: true }));
			}
		}
		const sheet = App.sheet({ title: o.title || T("选择卡组"), className: "sheet-tall", body: [tabs, h("div", { class: "search" }, icon("search"), input), listBox], onClose: function () { if (!picked) resolve(null); } });
		function choose(id) { picked = true; sheet.close(); resolve(id); }
		input.addEventListener("input", fill);
		fill();
	});
};

// ------------------------------------------------------------------ deck detail
function sortedEntries(id) {
	const groups = { Pokemon: [], Trainer: [], Energy: [] };
	for (const e of core.deckEntries(id)) groups[groupOf(e.card ? e.card.card_type : e.entry.card_type)].push(e);
	groups.Trainer.sort((a, b) => (TRAINER_ORDER[a.card ? a.card.card_type : ""] || 0) - (TRAINER_ORDER[b.card ? b.card.card_type : ""] || 0));
	return groups;
}
App.views.deck = function (args) {
	const id = Number(args[0]);
	const d = core.deckJson(id);
	if (!d) { const m = App.page(T("卡组"), { back: "decks" }); m.body.appendChild(h("p", { class: "muted pad", text: T("这副卡组不在了。") })); return m; }
	const sum = core.listDecks().find((x) => x.id === id);
	const kind = core.deckKind(id);
	const pc = core.precon(id);
	const actions = [];
	// the guide is long: the way to play with the deck is also at the head of the page
	const ready = sum.total === 60 && !core.validateDeck(d).length;
	actions.push(h("button", { type: "button", class: "btn btn-tint btn-sm deck-use", "aria-label": T("用这副打"), disabled: ready ? null : true, onclick: function () { core.setPrefs({ lastPlayerDeck: id }); App.go(""); App.toast(T("已选为我的卡组")); } }, icon("play"), h("span", { text: T("用这副打") })));
	if (kind === "user") actions.push(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.go("edit/" + id); } }, icon("edit"), T("编辑")));
	const main = App.page(sum.name, { back: function () { App.go("decks/" + kind); }, sub: pc ? T("{0} · {1} 发售", pc.product, pc.date) : KIND_LABEL[kind], actions: actions });
	const body = main.body;

	// (2.1.0) The deck itself comes first: its fan, what it is made of (how many Pokémon, Trainer and Energy cards -
	// drawn as one bar and said in numbers), the colours it has won, and what can be done with it. How to play it
	// follows.
	const problems = sum.total === 60 ? core.validateDeck(d) : [T("卡组现在是 {0} 张，要正好 60 张才能对战", sum.total)];
	const bar = h("section", { class: "panel deck-actions deck-hero" });
	const art = h("div", { class: "deck-hero-art " + (coverOf(id) && coverOf(id).card ? App.typeClass(coverOf(id).card) : "") }, App.deckFan(id, { size: "m", deal: true, key: "hero", pics: "mirror" }));
	const parts = [["p", T("宝可梦 {0}", sum.pokemon), sum.pokemon], ["t", T("训练家 {0}", sum.trainer), sum.trainer], ["e", T("能量 {0}", sum.energy), sum.energy]];
	const mix = h("div", { class: "mix", role: "img", "aria-label": parts.map(function (x) { return x[1]; }).join(T("、")) });
	for (const x of parts) if (x[2] > 0) mix.appendChild(h("i", { class: "mix-" + x[0], style: { flexGrow: String(x[2]) } }));
	const facts = h("div", { class: "deck-hero-facts" }, mix,
		h("div", { class: "deck-row-tags big" }, h("i", { class: "mix-p", text: parts[0][1] }), h("i", { class: "mix-t", text: parts[1][1] }), h("i", { class: "mix-e", text: parts[2][1] }), h("i", { class: sum.total === 60 ? "" : "bad", text: T("共 {0}", sum.total) }), h("i", { class: "pilot", text: T("电脑拿这副时：{0}", App.pilotLabel(id)) })));
	if (problems.length) facts.appendChild(h("ul", { class: "problems" }, problems.map((p) => h("li", { text: p }))));
	bar.appendChild(h("div", { class: "deck-hero-top" }, art, facts));
	// the colours this deck has earned: one tile per level
	const prog = core.progress(id);
	const tiles = h("div", { class: "lv-tiles" });
	for (const L of App.levels) {
		const w = prog.wins[L.n - 1], n = prog.games[L.n - 1];
		tiles.appendChild(h("div", { class: "lv-tile lv" + L.n + (w > 0 ? " lit" : "") }, h("b", null, App.levelDot(L.n, w > 0), L.name), h("span", { text: n ? T("{0} 胜 / {1} 局", w, n) : T("还没打过") })));
	}
	bar.appendChild(tiles);
	bar.appendChild(h("p", { class: "muted small", text: prog.top ? T("用这副卡组赢过哪一档的电脑，就点亮哪种颜色。") : T("用这副卡组赢一局，就点亮对手那一档的颜色：白、绿、紫、金、彩。") }));
	bar.appendChild(h("div", { class: "btn-row" },
		h("button", { type: "button", class: "btn btn-primary", disabled: problems.length ? true : null, onclick: function () { core.setPrefs({ lastPlayerDeck: id }); App.go(""); App.toast(T("已选为我的卡组")); } }, icon("play"), T("用这副打")),
		h("button", { type: "button", class: "btn btn-plain", disabled: problems.length ? true : null, onclick: function () { core.setPrefs({ lastAiDeck: id }); App.go(""); App.toast(T("已选为对手的卡组")); } }, T("让对手用")),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { const nid = core.copyDeck(id); App.toast(T("已复制到「我的卡组」")); App.go("edit/" + nid); } }, icon("copy"), T("复制为我的卡组"))));
	body.appendChild(bar);

	// what the deck is about: its plan, its core Pokémon, a note for every card, the player's own notes
	if (App.guidePanel) body.appendChild(App.guidePanel(id, { open: function (uid) {
		const e = core.deckEntries(id).find(function (x) { return x.uid === uid; });
		if (e) openCardInDeck(id, e);
	} }));

	// the cards themselves, by kind
	const groups = sortedEntries(id);
	for (const g of GROUPS) {
		const list = groups[g[0]];
		if (!list.length) continue;
		const n = list.reduce((s, e) => s + e.count, 0);
		const sec = h("section", { class: "panel deck-cards" }, h("h2", { text: g[1] + " " + n }));
		const grid = h("div", { class: "card-grid" });
		for (const e of list) {
			const skins = core.skinsFor(id, e.uid, e.count);
			const mixed = skins.some((s) => !s || !skins[0] || s[0] !== skins[0][0] || s[1] !== skins[0][1]);
			const tile = h("button", { type: "button", class: "tile", onclick: function () { openCardInDeck(id, e); } },
				App.cardEl({ uid: e.uid, print: skins[0] }, { size: "m", key: "deck" + id, badge: true }),
				mixed ? h("span", { class: "tile-mixed", text: T("多版本") }) : null,
				h("span", { class: "tile-cap" }, h("span", { class: "tile-name", text: e.card ? e.card.name : e.entry.name }), h("b", { class: "tile-count", text: "×" + e.count })));
			if (!e.card) tile.classList.add("missing");
			grid.appendChild(tile);
		}
		sec.appendChild(grid);
		body.appendChild(sec);
	}

	// the hand a match begins with, in numbers; the deck's versions and what it differs in from another deck (2.0.0)
	body.appendChild(oddsPanel(id));
	body.appendChild(versionsPanel(id, kind));

	const skinBar = h("section", { class: "panel" }, h("div", { class: "panel-row" },
		h("div", null, h("h2", { text: T("卡面版本") }), h("p", { class: "muted small", text: T("点下面任意一张卡，可以给每一张单独挑版本（普卡、AR、SR、SAR、UR…）。只换卡面，效果不变。") })),
		h("div", { class: "btn-col" },
			h("button", { type: "button", class: "btn btn-gold btn-sm", onclick: function () { const n = core.maxRarityAll(id); App.dropImages(); App.toast(T("已把 {0} 种卡换成最高罕贵度的版本", n), 2600); App.render(); } }, icon("star"), T("一键全换最高罕")),
			h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: function () { core.resetSkins(id); App.dropImages(); App.toast(T("已恢复默认卡面")); App.render(); } }, T("恢复默认")))));
	body.appendChild(skinBar);

	if (App.mat) {
		const matRow = h("div", { class: "mat-row" });
		const fillMat = function () {
			App.clear(matRow);
			const m = core.matOf(id), size = App.mat.thumbSize(54);
			matRow.appendChild(App.mat.thumb(m.id, size[0], size[1]));
			matRow.appendChild(h("span", { class: "row-text" }, h("b", { text: m.own ? T("单独用：{0}", App.mat.nameOf(m.id)) : T("跟随全局（{0}）", App.mat.nameOf(m.id)) }), h("small", { text: T("你用这副卡组对战时，牌桌下面铺的背景。") })));
			matRow.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.matPicker({ deck: id, own: true, onClose: fillMat }); } }, icon("image"), T("选择")));
		};
		fillMat();
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("牌桌背景") }), matRow));
	}

	if (kind === "user") body.appendChild(h("div", { class: "btn-row pad" }, h("button", { type: "button", class: "btn btn-ghost", onclick: function () {
		App.confirm(T("删除「{0}」？这一步不能撤销。", sum.name), T("删除"), true).then(function (ok) { if (ok) { core.deleteUserDeck(id); App.toast(T("已删除")); App.go("decks/user"); } });
	} }, icon("trash"), T("删除这副卡组"))));
	return main;
};

// ------------------------------------------------------------------ two panels that stay folded until asked for (2.0.0)
const openFold = Object.create(null);          // which of them are open (for as long as the page is loaded)
function fold(key, title, sub, build, cls) {
	const sec = h("section", { class: "panel fold " + (cls || ""), "data-fold": key });
	const box = h("div", { class: "fold-body" });
	const btn = h("button", { type: "button", class: "btn btn-plain btn-sm fold-btn", "aria-expanded": "false" });
	const set = function (open) {
		openFold[key] = open;
		sec.classList.toggle("open", open);
		btn.setAttribute("aria-expanded", open ? "true" : "false");
		btn.textContent = open ? T("收起") : T("展开");
		App.clear(box);
		if (open) build(box);
	};
	btn.onclick = function () { set(!openFold[key]); };
	sec.appendChild(h("div", { class: "panel-row" }, h("div", null, h("h2", { text: title }), sub ? h("p", { class: "muted small", text: sub }) : null), btn));
	sec.appendChild(box);
	set(!!openFold[key]);
	return sec;
}
// The hand a match begins with: exact numbers from the list of cards (core.openingOdds), no games are played.
const pct = function (p) { return p >= 0.9995 ? "100%" : (p < 0.0005 ? "0%" : (p < 0.1 ? (p * 100).toFixed(1) : String(Math.round(p * 100))) + "%"); };
function oddsPanel(id) {
	const o = core.openingOdds(id);
	if (!o || !o.ok) return h("section", { class: "panel fold", "data-fold": "odds" + id, "data-ok": "0" }, h("h2", { text: T("起手概率") }), h("p", { class: "muted small", text: T("卡组里有基础宝可梦、张数够了以后，这里会算出起手的各种概率。") }));
	return fold("odds" + id, T("起手概率"), T("重抽、起手有没有能量、每张卡起手摸到和被放进奖赏卡的机会。"), function (box) {
		const tile = function (v, label, key) { return h("div", { class: "odds-tile", "data-odds": key, "data-value": String(v) }, h("b", { text: pct(v) }), h("span", { text: label })); };
		box.appendChild(h("div", { class: "odds-tiles" }, tile(o.mulligan, T("第一手没有基础宝可梦，要重抽"), "mulligan"), tile(o.oneBasic, T("起手只有 1 只基础宝可梦"), "one"), tile(o.energyOpen, T("起手有能量"), "energy"), tile(o.energyTurn2, T("到第 2 个回合摸到过能量"), "energy2")));
		const tb = h("tbody");
		let all = false;
		const rows = function () {
			App.clear(tb);
			for (const c of (all ? o.cards : o.cards.slice(0, 10))) {
				const card = core.card(c.uid);
				tb.appendChild(h("tr", { "data-uid": c.uid }, h("td", null, h("span", { class: "odds-name", text: card ? card.name : c.uid }), h("small", { text: "×" + c.n })),
					h("td", { class: "num", text: pct(c.open) }), h("td", { class: "num", text: pct(c.turn2) }), h("td", { class: "num", text: pct(c.prized) })));
			}
		};
		rows();
		box.appendChild(h("div", { class: "tbl-wrap" }, h("table", { class: "tbl odds-tbl" }, h("thead", null, h("tr", null, h("th", { text: T("卡") }), h("th", { class: "num", text: T("起手有") }), h("th", { class: "num", text: T("第 2 回合前") }), h("th", { class: "num", text: T("在奖赏卡里") }))), tb)));
		if (o.cards.length > 10) {
			const more = h("button", { type: "button", class: "btn btn-ghost btn-sm odds-more", onclick: function () { all = !all; rows(); more.textContent = all ? T("只看前 10 种") : T("显示全部 {0} 种", o.cards.length); } }, T("显示全部 {0} 种", o.cards.length));
			box.appendChild(more);
		}
		box.appendChild(h("p", { class: "muted small", text: T("都是按卡表算出来的准确数字，没有靠模拟：起手 7 张里没有基础宝可梦会洗回去重抽，这一点已经算在里面。「第 2 回合前」是起手 7 张加上两次回合开始的抽牌，不算用卡检索到的。同名的训练家卡和能量卡合在一起算。") }));
	}, "fold-odds");
}
// The versions of a deck of one's own (core.deckVersions), and what two lists of cards differ in.
function diffSheet(title, sub, from, to, labels) {
	const d = core.deckDiff(from, to), sum = function (l) { return l.reduce(function (s, e) { return s + e[1]; }, 0); };
	const list = function (rows, sign, cls) {
		const ul = h("ul", { class: "diff-list " + cls });
		for (const e of rows) { const c = core.card(e[0]); ul.appendChild(h("li", { "data-uid": e[0] }, h("b", { text: sign + e[1] }), h("span", { text: c ? c.name : e[0] }))); }
		return ul;
	};
	App.sheet({ title: title, sub: sub, className: "sheet-diff", body: h("div", { class: "diff", "data-same": String(d.same), "data-plus": String(sum(d.plus)), "data-minus": String(sum(d.minus)) },
		!d.plus.length && !d.minus.length ? h("p", { class: "muted", text: T("两份卡表完全一样。") }) : null,
		d.plus.length ? h("div", null, h("h3", { text: labels[0] }), list(d.plus, "+", "plus")) : null,
		d.minus.length ? h("div", null, h("h3", { text: labels[1] }), list(d.minus, "−", "minus")) : null,
		d.plus.length || d.minus.length ? h("p", { class: "muted small", text: T("另外 {0} 张是一样的。", d.same) }) : null),
	buttons: [{ label: T("好"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }] });
}
function versionsPanel(id, kind) {
	const mine = kind === "user";
	return fold("ver" + id, mine ? T("版本和对比") : T("和别的卡组对比"), mine ? T("这副卡组改过几次、每一版打得怎么样；也可以和另一副卡组比。") : T("看这副卡组和另一副差在哪些卡上。"), function (box) {
		const v = core.deckVersions(id);
		if (mine && !v.list.length) box.appendChild(h("p", { class: "muted", text: T("用这副卡组打完一局，这里就会记下当时的卡表；以后改了卡表再打，就是一个新的版本，各版的胜负分开算。") }));
		if (mine && v.list.length) {
			if (v.edited) box.appendChild(h("p", { class: "ver-edited" }, h("span", { text: T("现在的卡表改过，还没有打过。") }),
				h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "ver-now", onclick: function () { diffSheet(T("改了什么"), T("和最近打过的那一版比"), v.list[0].cards, v.cards, [T("加进来的"), T("拿出去的")]); } }, T("看改了什么"))));
			const ul = h("ul", { class: "ver-list" });
			v.list.forEach(function (x, i) {
				const prev = v.list[i + 1], d = prev ? core.deckDiff(prev.cards, x.cards) : null;
				const moved = d ? d.plus.reduce(function (s, e) { return s + e[1]; }, 0) : 0;
				ul.appendChild(h("li", { class: "ver" + (x.current ? " current" : ""), "data-ver": x.h, "data-n": String(x.n), "data-w": String(x.w) },
					h("span", { class: "ver-main" }, h("b", { text: App.fmtDate(x.t) }), x.current ? h("i", { class: "ver-tag", text: T("现在这一版") }) : null),
					h("span", { class: "ver-sub", text: T("{0} 胜 / {1} 局", x.w, x.n) + " · " + (d ? T("比上一版换了 {0} 张", moved) : T("最早记下的一版")) }),
					h("span", { class: "ver-btns" },
						d ? h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "ver-diff", onclick: function () { diffSheet(T("这一版改了什么"), App.fmtDate(x.t), prev.cards, x.cards, [T("加进来的"), T("拿出去的")]); } }, T("看改动")) : null,
						x.h !== v.now ? h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "ver-restore", onclick: function () {
							App.confirm(T("把卡表换回 {0} 的这一版？现在的卡表会被替换。", App.fmtDate(x.t)), T("换回"), false).then(function (ok) {
								if (!ok) return;
								const r = core.restoreVersion(id, x.h);
								if (r) { App.toast(r.gone ? T("已换回；有 {0} 张卡现在已经没有了，没放回来", r.gone) : T("已换回这一版")); App.render(); }
							});
						} }, T("换回这一版")) : null)));
			});
			box.appendChild(ul);
		}
		box.appendChild(h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-plain", "data-act": "deck-compare", onclick: function () {
			App.pickDeck({ title: T("和哪一副比"), current: id }).then(function (other) {
				if (other != null && Number(other) !== id) diffSheet(T("两副卡组差在哪"), T("{0}  和  {1}", App.deckName(id), App.deckName(other)), core.deckList(other), core.deckList(id), [T("这一副多出来的"), T("另一副多出来的")]);
			});
		} }, icon("swap"), T("和另一副卡组比"))));
	}, "fold-ver");
}

// card sheet inside a deck: text + the printing picker
function openCardInDeck(deckId, e) {
	const uid = e.uid, count = e.count;
	let copy = -1;                                         // -1 = all copies together
	const prints = core.printsOf(uid);
	// What can be chosen. In Chinese: the Chinese printings - the same one is often listed under several products
	// and is shown once. In another language: that language's printings of the card, each one standing for a
	// Chinese printing with the same picture (which is what is stored, so the choice holds in every language).
	const faceKey = function (p) { return (p[2] || "") + "|" + (p[3] || "") + "|" + ((core.printInfo(p).code || "").replace(/[a-z]$/, "")); };
	const seen = new Set(), options = [];
	const inLang = core.langPics() ? core.langPrintsOf(uid) : [];
	if (inLang.length) for (const o of inLang) options.push({ ref: o.ref, lp: o.lp });
	else for (const p of prints) { const k = faceKey(p); if (seen.has(k)) continue; seen.add(k); options.push({ ref: [p[0], p[1]], p: p, lp: null }); }
	const current = function () { return core.skinsFor(deckId, uid, count); };
	const preview = h("div", { class: "detail-card" });
	const copyBar = h("div", { class: "seg seg-wrap" });
	const grid = h("div", { class: "print-grid" });
	const which = h("div", { class: "print-which" });        // which printing the chosen one is (and, in another language, what has to be said about it)
	const look = h("div", { class: "print-look" });          // with pictures off: the way to the card on its own (inspect.js)
	const info = h("div", { class: "detail-info" }, App.cardText(uid));
	if (core.cardStatus(uid) === "unimplemented") info.appendChild(h("p", { class: "warn", text: T("这张卡的效果在规则引擎里还没有实现，对战时只会按白板处理。") }));
	if (App.autoNote(uid)) info.appendChild(h("p", { class: "muted small auto-note", text: App.autoNote(uid) }));
	// is this option what the copy (ref) shows?
	function shows(o, ref) {
		if (!ref) return false;
		if (o.lp) { const lp = core.langPrint(uid, ref); return !!lp && lp.index === o.lp.index; }
		if (o.ref[0] === ref[0] && o.ref[1] === ref[1]) return true;
		const q = prints.find((x) => x[0] === ref[0] && x[1] === ref[1]);
		return !!q && faceKey(q) === faceKey(o.p);
	}
	function isChosen(o) { const cur = current(); return copy < 0 ? cur.every((s) => shows(o, s)) : shows(o, cur[copy]); }
	function paint() {
		const cur = current();
		App.clear(preview);
		const shown = cur[copy < 0 ? 0 : copy];
		// with pictures off a big card would only repeat the text below
		preview.hidden = !(shown && App.picturesOf({ uid: uid, print: shown }, "l").length);
		if (!preview.hidden) preview.appendChild(App.bigCard({ uid: uid, print: shown }, App.cardEl({ uid: uid, print: shown }, { size: "l", key: "pick" })));
		App.clear(look);
		if (preview.hidden) { const b = App.inspectButton({ uid: uid, print: shown || null }); if (b) look.appendChild(b); }
		look.hidden = !look.firstChild;
		App.clear(copyBar);
		copyBar.hidden = count <= 1;                          // (empty, it would still show as a dot)
		if (count > 1) {
			copyBar.appendChild(h("button", { type: "button", class: "seg-item" + (copy < 0 ? " on" : ""), onclick: function () { copy = -1; paint(); } }, T("全部 {0} 张", count)));
			for (let i = 0; i < count; i++) copyBar.appendChild(h("button", { type: "button", class: "seg-item" + (copy === i ? " on" : ""), onclick: function () { copy = i; paint(); } }, T("第 {0} 张", i + 1)));
		}
		App.clear(grid);
		const withPics = !!core.prefs().images;
		grid.classList.toggle("print-grid-text", !withPics);
		if (!options.length) grid.appendChild(h("p", { class: "muted", text: T("公开数据集里没有找到这张卡的卡面，对战时显示文字卡面。") }));
		for (const o of options) {
			const s = App.printShown(uid, o.ref);
			const col = h("span", { class: "print-col", raw: o.lp ? o.lp.name : core.printInfo(o.p).collection });
			if (!o.lp && core.cardLang !== "zh") col.lang = "zh-CN";
			const btn = h("button", { type: "button", class: "print" + (isChosen(o) ? " on" : "") + (withPics ? "" : " print-text"), onclick: function () {
				core.setSkin(deckId, uid, copy, [o.ref[0], o.ref[1]], count);
				paint();
			} },
				withPics ? App.cardEl({ uid: uid, print: [o.ref[0], o.ref[1]] }, { size: "s", key: "print" }) : null,
				h("span", { class: "rar " + App.rarityClass(s.rarity), text: App.rarityText(s.rarity) || "—" }),
				col,
				h("span", { class: "print-no", raw: o.lp ? o.lp.number : (core.printInfo(o.p).number || "") }));
			btn.querySelectorAll("img").forEach(function (im) { im.loading = "lazy"; });
			grid.appendChild(btn);
		}
		App.clear(which);
		// in another language: a printing chosen in Chinese that has no printing with the same picture over there
		const now = shown && inLang.length ? App.printShown(uid, shown) : null;
		if (now && now.note) which.appendChild(h("p", { class: "muted small print-note", text: now.note }));
		which.hidden = !which.firstChild;
	}
	paint();
	const c = core.card(uid);
	App.sheet({ title: c ? c.name : T("卡牌"), sub: T("这副卡组里有 {0} 张 · {1} 个版本可选", count, options.length), className: "sheet-detail sheet-tall",
		body: h("div", { class: "detail" + (preview.hidden ? " detail-text" : "") }, preview, h("div", { class: "detail-side" }, look, h("h3", { class: "sec-title", text: T("挑版本") }), copyBar, grid, which, info)),
		onClose: function () { App.dropImages(); App.render(); } });
}

// ------------------------------------------------------------------ editor (my decks)
App.views.edit = function (args) {
	const id = Number(args[0]);
	if (core.deckKind(id) !== "user") { const m = App.page(T("编辑卡组"), { back: "decks" }); m.body.appendChild(h("p", { class: "muted pad", text: T("只有「我的卡组」可以编辑。打开一副卡组后点「复制为我的卡组」。") })); return m; }
	const deck = JSON.parse(JSON.stringify(core.deckJson(id)));
	const main = App.page(T("编辑卡组"), { back: function () { App.go("deck/" + id); } });
	const body = main.body;
	const nameInput = h("input", { type: "text", class: "input", maxlength: "40", value: deck.deck_name || "", "aria-label": T("卡组名字") });
	nameInput.addEventListener("change", function () { deck.deck_name = nameInput.value.trim() || T("我的卡组"); save(false); });
	const status = h("div", { class: "edit-status" });
	const listBox = h("div", { class: "edit-list" });
	body.appendChild(h("section", { class: "panel" }, h("div", { class: "field" }, h("span", { class: "field-label", text: T("名字") }), nameInput), status,
		h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-primary", onclick: addCards }, icon("plus"), T("加卡")), h("button", { type: "button", class: "btn btn-plain", onclick: function () { App.go("deck/" + id); } }, T("完成")))));
	body.appendChild(h("section", { class: "panel" }, listBox));
	function total() { return deck.cards.reduce((s, e) => s + (Number(e.count) || 0), 0); }
	function save(repaint) {
		deck.cards = deck.cards.filter((e) => (Number(e.count) || 0) > 0);
		core.saveUserDeck(deck);
		if (repaint !== false) paint();
	}
	function limitFor(c) { return c.card_type === "Basic Energy" ? 60 : 4; }
	function change(uid, delta) {
		const c = core.card(uid);
		if (!c) return;
		let e = deck.cards.find((x) => x.set_code + "_" + x.card_index === uid);
		if (delta > 0) {
			if (total() >= 60) { App.toast(T("已经 60 张了"), 1800, "bad"); return; }
			// (copies are counted by the card's name, whichever of its entries they are in: core.copiesOf)
			if (c.card_type !== "Basic Energy" && core.copiesOf(deck.cards, uid) >= 4) { App.toast(T("同名卡最多 4 张"), 1800, "bad"); return; }
			if (!e) { e = core.makeEntry(uid, 0); deck.cards.push(e); }
		}
		if (!e) return;
		e.count = Math.max(0, Math.min(limitFor(c), e.count + delta));
		save();
	}
	function paint() {
		const t = total();
		App.clear(status);
		status.appendChild(h("div", { class: "edit-total " + (t === 60 ? "ok" : "bad") }, h("b", { text: t + " / 60" }), h("span", { text: t === 60 ? T("张数正好") : (t < 60 ? T("还差 {0} 张", 60 - t) : T("多了 {0} 张", t - 60)) })));
		const problems = t === 60 ? core.validateDeck(deck) : [];
		if (!deck.cards.some((e) => { const c = core.card(e.set_code + "_" + e.card_index); return c && c.card_type === "Pokemon" && c.stage === "Basic"; })) problems.push(T("卡组里至少要有 1 只基础宝可梦"));
		if (problems.length) status.appendChild(h("ul", { class: "problems" }, problems.map((p) => h("li", { text: p }))));
		App.clear(listBox);
		if (!deck.cards.length) { listBox.appendChild(h("p", { class: "muted", text: T("还没有卡。点上面的「加卡」。") })); return; }
		const groups = { Pokemon: [], Trainer: [], Energy: [] };
		for (const e of deck.cards) groups[groupOf(e.card_type)].push(e);
		for (const g of GROUPS) {
			if (!groups[g[0]].length) continue;
			listBox.appendChild(h("h3", { class: "sec-title", text: g[1] + " " + groups[g[0]].reduce((s, e) => s + e.count, 0) }));
			for (const e of groups[g[0]]) {
				const uid = e.set_code + "_" + e.card_index;
				const c = core.card(uid);
				listBox.appendChild(h("div", { class: "edit-row " + App.typeClass(c) },
					h("button", { type: "button", class: "edit-name", onclick: function () { App.showCard({ uid: uid, print: core.defaultPrint(id, uid) }); } }, h("b", { text: e.name }), h("small", { text: c ? App.kindLine(c) + (c.card_type === "Pokemon" ? " · HP " + c.hp : "") : T("没有数据") })),
					h("div", { class: "stepper" },
						h("button", { type: "button", class: "btn-icon", "aria-label": T("减少"), onclick: function () { change(uid, -1); } }, icon("minus")),
						h("b", { text: String(e.count) }),
						h("button", { type: "button", class: "btn-icon", "aria-label": T("增加"), onclick: function () { change(uid, 1); } }, icon("plus")))));
			}
		}
	}
	function addCards() {
		let filter = "all", type = "", stage = "", fresh = false;
		const input = h("input", { type: "search", class: "input", placeholder: T("搜卡名（中文或英文）"), "aria-label": T("搜索卡牌"), autocapitalize: "off", autocorrect: "off" });
		const chips = h("div", { class: "seg seg-wrap" });
		const more = h("div", { class: "seg seg-wrap seg-more" });
		const results = h("div", { class: "edit-list" });
		const FILTERS = [["all", T("全部")], ["Pokemon", T("宝可梦")], ["Supporter", T("支援者")], ["Item", T("物品")], ["Tool", T("道具")], ["Stadium", T("竞技场")], ["Energy", T("能量")]];
		const TYPES = [["G", T("草")], ["R", T("火")], ["W", T("水")], ["L", T("雷")], ["P", T("超")], ["F", T("斗")], ["D", T("恶")], ["M", T("钢")], ["N", T("龙")], ["C", T("无")]];
		const STAGES = [["Basic", T("基础")], ["Stage 1", T("1阶")], ["Stage 2", T("2阶")]];
		function fill() {
			App.clear(chips);
			for (const f of FILTERS) chips.appendChild(h("button", { type: "button", class: "seg-item" + (filter === f[0] ? " on" : ""), onclick: function () { filter = f[0]; if (filter !== "Pokemon") { type = ""; stage = ""; } fill(); } }, f[1]));
			// only what was released lately (about three months back from the newest card): what a new version has added
			chips.appendChild(h("button", { type: "button", class: "seg-item seg-fresh" + (fresh ? " on" : ""), "aria-pressed": fresh ? "true" : "false", title: T("只看最近三个月发售的卡"), "data-act": "fresh", onclick: function () { fresh = !fresh; fill(); } }, T("新卡")));
			// with a couple of thousand Pokémon, narrowing by type and stage is how one browses them
			App.clear(more);
			more.hidden = filter !== "Pokemon";
			if (filter === "Pokemon") {
				for (const t of TYPES) more.appendChild(h("button", { type: "button", class: "seg-item" + (type === t[0] ? " on" : ""), "aria-pressed": type === t[0] ? "true" : "false", onclick: function () { type = type === t[0] ? "" : t[0]; fill(); } }, t[1]));
				for (const t of STAGES) more.appendChild(h("button", { type: "button", class: "seg-item" + (stage === t[0] ? " on" : ""), "aria-pressed": stage === t[0] ? "true" : "false", onclick: function () { stage = stage === t[0] ? "" : t[0]; fill(); } }, t[1]));
			}
			App.clear(results);
			const q = input.value;
			const found = core.searchCards(q, function (c) {
				if (fresh && !core.isFresh(c)) return false;
				if (filter === "all") return true;
				if (filter === "Energy") return c.card_type.indexOf("Energy") >= 0;
				if (c.card_type !== filter) return false;
				return (!type || c.energy_type === type) && (!stage || c.stage === stage);
			});
			// the newest first, each set in its own order
			if (fresh) found.sort(function (a, b) { const x = core.data.cards[a], y = core.data.cards[b]; return String(y.release_date || "").localeCompare(String(x.release_date || "")) || String(x.set_code).localeCompare(String(y.set_code)) || String(x.card_index).localeCompare(String(y.card_index)); });
			if (!q.trim() && filter === "all" && !fresh) { results.appendChild(h("p", { class: "muted", text: T("输入名字，或先选一个类别。共收录 {0} 张卡。", found.length) })); return; }
			if (!found.length) { results.appendChild(h("p", { class: "muted", text: T("没有找到。没收录的卡，是规则引擎还做不了效果的卡。") })); return; }
			// several entries can be the same card reprinted in different sets: list one per name + text
			const seen = new Set();
			let shown = 0;
			for (const uid of found) {
				const c = core.card(uid);
				const key = c.name + "|" + c.card_type + "|" + (c.hp || "") + "|" + (c.attacks || []).map((a) => a.name + a.damage).join(",") + "|" + (c.abilities || []).map((a) => a.name).join(",");
				if (seen.has(key)) continue;
				seen.add(key);
				if (shown++ >= 80) { results.appendChild(h("p", { class: "muted", text: T("结果太多，只显示前 80 个，请再输入几个字{0}。", filter === "Pokemon" ? T("，或者选属性、选阶段") : "") })); break; }
				const have = deck.cards.find((x) => x.set_code + "_" + x.card_index === uid);
				const row = h("div", { class: "edit-row " + App.typeClass(c) },
					h("button", { type: "button", class: "edit-name", onclick: function () { App.showCard({ uid: uid, print: core.defaultPrint(id, uid) }); } }, h("b", null, c.name, core.autoKind(uid) ? h("i", { class: "auto-tag", title: T("按官方卡表补录的卡"), text: T("补") }) : null), h("small", { text: App.kindLine(c) + (c.card_type === "Pokemon" ? " · HP " + c.hp + " · " + (c.attacks || []).map((a) => a.name).join(" / ") : "") })),
					h("div", { class: "stepper" }, h("b", { text: have ? String(have.count) : "" }),
						h("button", { type: "button", class: "btn-icon", "aria-label": T("加入卡组"), onclick: function () { change(uid, 1); fill(); } }, icon("plus"))));
				results.appendChild(row);
			}
		}
		input.addEventListener("input", fill);
		App.sheet({ title: T("加卡"), className: "sheet-tall", body: [h("div", { class: "search" }, icon("search"), input), chips, more, results] });
		fill();
	}
	paint();
	return main;
};
})();
