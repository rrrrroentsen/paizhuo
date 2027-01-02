// 牌桌 · more than one match (2.0.0): the gym challenge and tournaments.
// Two pages (#/gym, #/cup) and what the table says when a match of one of them ends. What counts as beaten, who
// plays whom and how the other tables of a tournament end is core.js (core.gym*, core.cup*); this file draws it.
// The thirteen opponents of the challenge and the players of a tournament are made up for this tool - names,
// pictures and badges are drawn here and belong to no game or series.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon;
let core = null;
App.initLeague = function (c) { core = c; };

// ------------------------------------------------------------------ drawing
const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs, kids) {
	const el = document.createElementNS(NS, tag);
	for (const k of Object.keys(attrs || {})) if (attrs[k] != null) el.setAttribute(k, String(attrs[k]));
	for (const kid of kids || []) if (kid) el.appendChild(kid);
	return el;
}
// two colours for each opponent: by the type it stands for, or its own
const TINT = { G: ["#6fbf63", "#2f6b3a"], R: ["#ee7b52", "#9c3b1f"], W: ["#58a8ea", "#245a96"], L: ["#f3cd4a", "#a07a10"], P: ["#b978dd", "#6a3491"], F: ["#d0945a", "#7a4a1e"], D: ["#6b7290", "#2a2e40"], M: ["#a9b7c5", "#556473"], N: ["#d2b35a", "#6b5a1e"], C: ["#d6dadf", "#858c95"],
	e3: ["#4cc4b1", "#1d6b60"], e4: ["#7b8cea", "#33408f"], ch: ["#f6d978", "#b8860b"] };
// a sign for each (strokes on a 24 x 24 field)
const SIGN = {
	g1: "M12 20.5v-8M12 12.5c0-4 3-6.5 7.5-6.5 0 4-3 6.5-7.5 6.5zM12 16c0-3-2.5-4.5-6.5-4.5 0 3 2.5 4.5 6.5 4.5z",
	g2: "M12 3.5c1 3.6 5.2 5.6 5.2 10.2a5.2 5.2 0 0 1-10.4 0c0-2 1-3.6 2-4.6.3 1.6 1 2.5 2 2.9-.4-3 .3-6.2 1.2-8.5z",
	g3: "M3 9.5c2-2.6 4-2.6 6 0s4 2.6 6 0 4-2.6 6 0M3 15.5c2-2.6 4-2.6 6 0s4 2.6 6 0 4-2.6 6 0",
	g4: "M13.5 3L6 13.5h5L10.5 21 18 10.5h-5z",
	g5: "M3.5 12S7 6.5 12 6.5 20.5 12 20.5 12 17 17.5 12 17.5 3.5 12 3.5 12zM12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM12 3v1.5M12 19.5V21",
	g6: "M3.5 19l5-9 3.5 5 2.5-3.5 6 7.5zM8.5 10l2-3.5 2.6 4.2",
	g7: "M16.5 14.5a7 7 0 0 1-7-10 7.6 7.6 0 1 0 10 10 7 7 0 0 1-3 0z",
	g8: "M4 8h13c0 2.6-2 4-5 4v3h3v3.5H7V15h3v-3c-3 0-5.5-1.5-6-4zM17 8h3.5",
	e1: "M5 7.5a7 7 0 0 0 14 0M5 12.5a7 7 0 0 0 14 0M12 7.5v13",
	e2: "M19 4C12 4 7 9 7 16v4.5M7 16c5 0 9-3 10.5-8M7 20.5l6-6",
	e3: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM15.5 8.5l-2 5-5 2 2-5z",
	e4: "M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",
	ch: "M4 18h16M4.5 18l-1-9.5 5 4 3.5-6.5 3.5 6.5 5-4-1 9.5",
};
// the outline of each gym's badge (on a 40 x 40 field)
const BADGE = {
	g1: "M20 4c10 4 14 14 10 26-6 6-14 6-20 0C6 18 10 8 20 4z",
	g2: "M20 3c3 8 12 12 12 21a12 12 0 0 1-24 0c0-9 9-13 12-21z",
	g3: "M20 3l14.7 8.5v17L20 37 5.3 28.5v-17z",
	g4: "M20 2l6.5 11.5L38 20l-11.5 6.5L20 38l-6.5-11.5L2 20l11.5-6.5z",
	g5: "M20 4a16 16 0 1 0 0 32 16 16 0 0 0 0-32z",
	g6: "M20 3l16.2 11.8-6.2 19H10l-6.2-19z",
	g7: "M13 4h14l9 9v14l-9 9H13l-9-9V13z",
	g8: "M20 3l14 5v11c0 9-6 15-14 18-8-3-14-9-14-18V8z",
};
let drawn = 0;
function tintOf(stage) { return TINT[stage.type] || TINT[stage.id] || TINT.C; }
function avatar(stage, size) {
	const t = tintOf(stage), id = "lg-a" + (++drawn);
	return svg("svg", { viewBox: "0 0 48 48", width: size || 44, height: size || 44, class: "lg-avatar", "aria-hidden": "true" }, [
		svg("defs", null, [svg("linearGradient", { id: id, x1: 0, y1: 0, x2: 1, y2: 1 }, [svg("stop", { offset: 0, "stop-color": t[0] }), svg("stop", { offset: 1, "stop-color": t[1] })])]),
		svg("circle", { cx: 24, cy: 24, r: 22, fill: "url(#" + id + ")" }),
		svg("circle", { cx: 24, cy: 24, r: 22, fill: "none", stroke: "rgba(255,255,255,.35)", "stroke-width": 1.5 }),
		svg("path", { d: SIGN[stage.id] || "", transform: "translate(9 9) scale(1.25)", fill: "none", stroke: "#fff", "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round" }),
	]);
}
// A badge is a small piece of metal: a rim of brass, the gym's colours as enamel inside it, a gloss on its upper
// half, and the sign raised on it. One that is not won yet is only its outline, as a hollow in the case.
function badge(stage, on, size) {
	const t = tintOf(stage), id = "lg-b" + (++drawn), d = BADGE[stage.id] || BADGE.g5, inset = "translate(20 20) scale(.82) translate(-20 -20)", sign = SIGN[stage.id] || "";
	const stops = function (gid, x2, y2, list) { return svg("linearGradient", { id: gid, x1: 0, y1: 0, x2: x2, y2: y2 }, list.map(function (st) { return svg("stop", { offset: st[0], "stop-color": st[1], "stop-opacity": st[2] == null ? null : st[2] }); })); };
	return svg("svg", { viewBox: "0 0 40 40", width: size || 38, height: size || 38, class: "lg-badge" + (on ? " on" : ""), "aria-hidden": "true" }, on ? [
		svg("defs", null, [stops(id, 0, 1, [[0, t[0]], [1, t[1]]]), stops(id + "r", 1, 1, [[0, "#fff4c8"], [0.45, "#d2a84c"], [1, "#7c5a14"]]), stops(id + "g", 0, 1, [[0, "#ffffff", 0.75], [0.55, "#ffffff", 0]])]),
		svg("path", { d: d, fill: "url(#" + id + "r)", stroke: "rgba(0,0,0,.35)", "stroke-width": 0.6, "stroke-linejoin": "round" }),
		svg("path", { d: d, transform: inset, fill: "url(#" + id + ")", stroke: "rgba(0,0,0,.28)", "stroke-width": 0.8, "stroke-linejoin": "round" }),
		svg("path", { d: d, transform: inset, fill: "url(#" + id + "g)", opacity: 0.5 }),
		svg("path", { d: sign, transform: "translate(10.4 11.2) scale(.8)", fill: "none", stroke: "rgba(0,0,0,.4)", "stroke-width": 2.1, "stroke-linecap": "round", "stroke-linejoin": "round" }),
		svg("path", { d: sign, transform: "translate(10.4 10.4) scale(.8)", fill: "none", stroke: "#fff", "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round" }),
	] : [
		svg("path", { d: d, fill: "rgba(0,0,0,.16)", stroke: "currentColor", "stroke-width": 1.3, "stroke-linejoin": "round" }),
		svg("path", { d: sign, transform: "translate(10.4 10.4) scale(.8)", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.55 }),
	]);
}

// ------------------------------------------------------------------ who they are
// name, what they are called, what they say before the match; a gym also has a badge
const WHO = {
	g1: { name: T("禾苗¦馆主"), place: T("草之道馆"), badge: T("新芽徽章"), says: T("新来的？别急，先把每个回合的能量贴好。") },
	g2: { name: T("炎秋¦馆主"), place: T("火之道馆"), badge: T("余烬徽章"), says: T("火要烧得快。看你能撑几个回合。") },
	g3: { name: T("阿汐¦馆主"), place: T("水之道馆"), badge: T("潮汐徽章"), says: T("潮水有进有退，换人上场也是一种进攻。") },
	g4: { name: T("小霆¦馆主"), place: T("雷之道馆"), badge: T("电弧徽章"), says: T("我出手很快，一眨眼就结束了。") },
	g5: { name: T("梦笛¦馆主"), place: T("超之道馆"), badge: T("梦境徽章"), says: T("你在想什么，我大概猜得到。") },
	g6: { name: T("岩叔¦馆主"), place: T("斗之道馆"), badge: T("磐石徽章"), says: T("站稳了再出拳，这是基本功。") },
	g7: { name: T("夜阑¦馆主"), place: T("恶之道馆"), badge: T("夜幕徽章"), says: T("天黑以后，才是我的时间。") },
	g8: { name: T("阿锻¦馆主"), place: T("钢之道馆"), badge: T("铁砧徽章"), says: T("千锤百炼。你的卡组经得起敲打吗？") },
	e1: { name: T("苍鳞¦四天王"), place: T("四天王 · 龙"), says: T("八枚徽章只是门票。从这里起，输一局就得从头再来。") },
	e2: { name: T("白羽¦四天王"), place: T("四天王 · 无色"), says: T("没有属性，也就没有弱点。") },
	e3: { name: T("司南¦四天王"), place: T("四天王 · 谋略"), says: T("后面三个回合，我已经替你算好了。") },
	e4: { name: T("观星¦四天王"), place: T("四天王 · 星象"), says: T("今晚的星象说，你会在这里停下。") },
	ch: { name: T("长庚¦冠军"), place: T("冠军"), says: T("一路打到这里，辛苦了。最后一局，拿出你最好的牌。") },
};
// the players of a tournament (core.CUP_NAMES of them)
const NAMES = [T("阿澈¦选手"), T("小满¦选手"), T("青柠¦选手"), T("栗子¦选手"), T("南风¦选手"), T("木木¦选手"), T("星河¦选手"), T("阿铁¦选手"), T("云舒¦选手"), T("半夏¦选手"), T("石头¦选手"), T("夏至¦选手"),
	T("麦冬¦选手"), T("小舟¦选手"), T("阿岚¦选手"), T("知了¦选手"), T("松果¦选手"), T("北辰¦选手"), T("豆包¦选手"), T("晚晴¦选手"), T("一帆¦选手"), T("苏木¦选手"), T("春生¦选手"), T("阿柚¦选手")];
function playerName(cur, i) { return i === 0 ? T("你") : (NAMES[cur.names[i - 1]] || T("选手 {0}", i)); }

function stageOf(id) { return core.gymStages().find(function (s) { return s.id === id; }) || null; }
function myDeck() {
	const all = core.listDecks(), id = Number(core.prefs().lastPlayerDeck);
	return all.some(function (d) { return d.id === id; }) ? id : 9900005;
}
function ready(id) { const d = core.listDecks().find(function (x) { return x.id === Number(id); }); return !!d && d.total === 60 && !core.validateDeck(core.deckJson(id)).length; }
// a match is begun; one that is still in progress is given up first, after asking
function begin(o) {
	const go = function () { App.startMatch(o); };
	const saved = App.savedMatch ? App.savedMatch() : null;
	if (saved) App.confirm(T("开新的一局会放弃还没打完的那一局。"), T("开新局"), true).then(function (ok) { if (ok) go(); }); else go();
}
// the match in progress, if it belongs to this (a gym match, a match of this round)
function savedFor(test) { const s = App.savedMatch ? App.savedMatch() : null; return s && s.mode && test(s.mode) ? s : null; }
function deckPicker(me, again) {
	return App.deckChip(me, T("我用"), function () { App.pickDeck({ title: T("选择我的卡组"), current: me }).then(function (id) { if (id != null) { core.setPrefs({ lastPlayerDeck: id }); again(); } }); }, true);
}

// ------------------------------------------------------------------ the gym challenge
App.views.gym = function () {
	const stages = core.gymStages(), g = core.gym(), me = myDeck(), badges = core.gymBadges();
	const main = App.page(T("道馆挑战"), { back: "", sub: T("徽章 {0} / 8", badges) });
	const body = main.body;
	const caseEl = h("div", { class: "lg-case", role: "img", "aria-label": T("徽章 {0} / 8", badges) });
	for (const s of stages.filter(function (x) { return x.kind === "gym"; })) {
		const cell = h("span", { class: "lg-slot" + (g.badges[s.id] ? " on" : ""), "data-badge": s.id, title: WHO[s.id].badge });
		cell.appendChild(badge(s, !!g.badges[s.id], 64));
		cell.appendChild(h("small", { text: WHO[s.id].badge }));
		caseEl.appendChild(cell);
	}
	body.appendChild(h("section", { class: "panel lg-head", "data-badges": String(badges) }, caseEl,
		h("p", { class: "muted small", text: T("八个道馆一个一个打，赢了拿徽章；集齐八枚，再去挑战四天王和冠军。道馆挑战的每一局都是正常的对局：照常记入战绩，也照常点亮颜色。") }),
		h("div", { class: "chips" }, deckPicker(me, App.render))));
	const going = savedFor(function (m) { return m.kind === "gym"; });
	const canPlay = ready(me);
	const row = function (s, state, note) {
		const w = WHO[s.id], li = h("li", { class: "lg-row " + state, "data-gym": s.id, "data-state": state });
		li.appendChild(h("span", { class: "lg-pic" }, avatar(s)));
		li.appendChild(h("span", { class: "lg-main" }, h("b", { text: w.name }), h("span", { class: "lg-place" }, s.type ? App.energy(s.type) : null, w.place), h("span", { class: "lg-deck" }, App.levelChip(s.level), h("i", { text: App.deckName(s.deck) }))));
		const tries = g.tries[s.id] || 0;
		const side = h("span", { class: "lg-side" });
		if (going && going.mode.stage === s.id) side.appendChild(h("button", { type: "button", class: "btn btn-primary btn-sm", "data-act": "gym-resume", onclick: function () { App.resumeMatch(); } }, icon("play"), T("继续")));
		else if (state === "open" || state === "won") side.appendChild(h("button", { type: "button", class: "btn " + (state === "open" ? "btn-primary" : "btn-plain") + " btn-sm", "data-act": "gym-go", disabled: canPlay ? null : true, onclick: function () {
			begin({ playerDeck: me, aiDeck: s.deck, first: "coin", level: s.level, mode: { kind: "gym", stage: s.id } });
		} }, state === "open" ? T("挑战") : T("再打")));
		else side.appendChild(h("span", { class: "lg-lock", "aria-label": T("还没开放") }, icon("lock")));
		li.appendChild(side);
		const under = [];
		if (state === "open") under.push(h("span", { class: "lg-says", text: T("「{0}」", w.says) }));
		if (note) under.push(h("span", { class: "lg-note", text: note }));
		if (tries) under.push(h("span", { class: "lg-tries", text: T("打过 {0} 次", tries) }));
		if (under.length) li.appendChild(h("span", { class: "lg-under" }, under));
		return li;
	};
	// the eight gyms
	const list = h("ul", { class: "lg-list" });
	let next = null;
	for (const s of stages.filter(function (x) { return x.kind === "gym"; })) {
		const b = g.badges[s.id], open = core.gymOpen(s.id, me);
		if (!b && open && !next) next = s.id;
		list.appendChild(row(s, b ? "won" : (open ? "open" : "locked"), b ? T("{0} · {1} · 用「{2}」", WHO[s.id].badge, App.fmtDate(b.t), b.name || App.deckName(b.deck)) : (open ? "" : T("先赢下前一个道馆"))));
	}
	body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("道馆") }), !canPlay ? h("p", { class: "problems", text: T("现在选的这副卡组还不能对战，先换一副。") }) : null, list));
	// the last five
	const five = h("ul", { class: "lg-list" });
	const run = g.run, mine = run && run.deck === me;
	for (const s of stages.filter(function (x) { return x.kind !== "gym"; })) {
		const won = !!run && run.won.indexOf(s.id) >= 0 && mine, open = core.gymOpen(s.id, me);
		const state = badges < 8 ? "locked" : (won ? "done" : (open && (s.id !== "e1" || !mine || !run.won.length) ? "open" : "locked"));
		five.appendChild(row(s, state, state === "done" ? T("这一轮已经赢下") : ""));
	}
	const fiveNote = badges < 8 ? T("集齐八枚徽章后开放。") :
		(run && !mine ? T("现在这一轮用的是「{0}」，已经赢了 {1} 位。换成别的卡组，要从第一位重新开始。", App.deckName(run.deck), run.won.length) :
			T("四天王和冠军要用同一副卡组连着打五局：输一局，这一轮就结束，要从第一位重新开始。"));
	body.appendChild(h("section", { class: "panel lg-five", "data-run": run ? String(run.won.length) : "" }, h("h2", { text: T("四天王和冠军") }), h("p", { class: "muted small", text: fiveNote }), five));
	if (g.hall.length) {
		const hall = h("ul", { class: "lg-hall" });
		for (const x of g.hall) hall.appendChild(h("li", null, icon("star"), h("b", { text: x.name || App.deckName(x.deck) }), h("span", { text: App.fmtDate(x.t) })));
		body.appendChild(h("section", { class: "panel", "data-hall": String(g.hall.length) }, h("h2", { text: T("殿堂") }), h("p", { class: "muted small", text: T("连赢四天王和冠军的卡组，记在这里。") }), hall));
	}
	if (badges || Object.keys(g.tries).length) body.appendChild(h("div", { class: "btn-row pad" }, h("button", { type: "button", class: "btn btn-ghost", "data-act": "gym-reset", onclick: function () {
		App.confirm(T("把道馆挑战清零？徽章和殿堂都会清掉，战绩不受影响。这一步不能撤销。"), T("清零"), true).then(function (ok) { if (ok) { core.gymReset(); App.render(); } });
	} }, T("把道馆挑战清零"))));
	return main;
};

// ------------------------------------------------------------------ a tournament
let newSize = 8;
App.views.cup = function () {
	const all = core.cup(), cur = all.cur, me = myDeck();
	const main = App.page(T("模拟比赛"), { back: "", sub: cur ? T("{0} 人 · 瑞士轮 {1} 轮", cur.size, core.cupRounds(cur.size)) : "" });
	const body = main.body;
	if (!cur) {
		const lv = core.levelOf(core.prefs().level);
		const sizeSel = h("div", { class: "seg", role: "radiogroup", "aria-label": T("人数") });
		for (const n of [8, 16]) sizeSel.appendChild(h("button", { type: "button", class: "seg-item" + (n === newSize ? " on" : ""), role: "radio", "aria-checked": n === newSize ? "true" : "false", "data-size": String(n), onclick: function () { newSize = n; App.render(); } }, T("{0} 人 · {1} 轮", n, core.cupRounds(n))));
		const lvSel = h("div", { class: "seg seg-lv", role: "radiogroup", "aria-label": T("电脑水平") });
		for (const L of App.levels) lvSel.appendChild(h("button", { type: "button", class: "seg-item lv" + L.n + (L.n === lv ? " on" : ""), role: "radio", "aria-checked": L.n === lv ? "true" : "false", "aria-label": T("{0}（{1}）", L.name, L.word), onclick: function () { core.setPrefs({ level: L.n }); App.render(); } }, App.levelDot(L.n), L.name));
		body.appendChild(h("section", { class: "panel lg-new" }, h("h2", { text: T("开一场比赛") }),
			h("p", { class: "muted small", text: T("瑞士轮：每一轮所有人都要打，胜场相同的人互相对上，不会重复遇到同一个对手。你自己的每一局在牌桌上打；其他桌的结果按两副卡组的强度决定。") }),
			h("div", { class: "chips" }, deckPicker(me, App.render)),
			h("div", { class: "field" }, h("span", { class: "field-label", text: T("人数") }), sizeSel),
			h("div", { class: "field" }, h("span", { class: "field-label", text: T("电脑水平") }), lvSel),
			!ready(me) ? h("p", { class: "problems", text: T("现在选的这副卡组还不能对战，先换一副。") }) : null,
			h("button", { type: "button", class: "btn btn-primary btn-big", "data-act": "cup-new", disabled: ready(me) ? null : true, onclick: function () { if (core.cupNew({ deck: me, size: newSize, level: lv, name: App.deckName(me) })) App.render(); } }, icon("cup"), T("开始比赛"))));
	} else {
		const total = core.cupRounds(cur.size), done = !cur.pairs, table = core.cupTable(cur), st = core.cupStandings(cur), mine = st.find(function (r) { return r.i === 0; });
		const head = h("section", { class: "panel panel-accent lg-cup", "data-round": String(cur.rounds.length + (done ? 0 : 1)), "data-done": done ? "1" : "0", "data-rank": String(mine.rank) });
		if (done) {
			head.appendChild(h("div", { class: "lg-final" }, h("b", { class: "lg-rank", text: T("第 {0} 名", mine.rank) }), h("span", { text: T("{0} 胜 {1} 负 · {2} 人", mine.w, mine.l, cur.size) })));
			head.appendChild(h("p", { class: "muted small" }, T("用的卡组："), h("b", { text: cur.name || App.deckName(cur.deck) }), " ", App.levelChip(cur.level)));
			head.appendChild(h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-primary", "data-act": "cup-close", onclick: function () { core.cupDrop(); App.render(); } }, T("收起来，再开一场"))));
		} else {
			const going = savedFor(function (m) { return m.kind === "cup" && m.id === cur.id && m.round === table.round; });
			const deckOk = ready(cur.deck);
			const pips = h("span", { class: "lg-pips", "aria-hidden": "true" });
			for (let r = 0; r < total; r++) { const x = cur.rounds[r] ? cur.rounds[r].find(function (q) { return q[0] === 0 || q[1] === 0; }) : null; pips.appendChild(h("i", { class: "lg-pip" + (x ? (x[2] === 0 ? " won" : " lost") : (r === cur.rounds.length ? " now" : "")) })); }
			head.appendChild(h("div", { class: "lg-cup-top" }, h("h2", { text: T("第 {0} / {1} 轮", table.round, total) }), pips));
			head.appendChild(h("div", { class: "lg-duel", "aria-hidden": "true" },
				h("span", { class: "lg-duel-side" }, App.deckFan(cur.deck, { key: "cupme" }), h("small", { text: T("你") })),
				h("b", { class: "lg-duel-vs", text: "VS" }),
				h("span", { class: "lg-duel-side" }, App.deckFan(table.deck, { key: "cupop", pics: Number(table.deck) === Number(cur.deck) ? "mirror" : "all" }), h("small", { text: playerName(cur, table.opp) }))));
			head.appendChild(h("p", { class: "lg-vs" }, h("b", { text: cur.name || App.deckName(cur.deck) }), h("i", { text: T(" 对 ") }), h("span", { text: T("{0}的「{1}」", playerName(cur, table.opp), App.deckName(table.deck)) })));
			head.appendChild(h("p", { class: "muted small" }, T("现在 {0} 胜 {1} 负 · ", mine.w, mine.l), App.levelChip(cur.level)));
			if (!deckOk) head.appendChild(h("p", { class: "problems", text: T("参赛的那副卡组现在不能对战（改过或者删掉了）。把它改回能对战的样子，或者放弃这场比赛。") }));
			head.appendChild(h("div", { class: "btn-row" },
				going ? h("button", { type: "button", class: "btn btn-primary", "data-act": "cup-resume", onclick: function () { App.resumeMatch(); } }, icon("play"), T("继续这一局")) :
					h("button", { type: "button", class: "btn btn-primary", "data-act": "cup-play", disabled: deckOk ? null : true, onclick: function () { begin({ playerDeck: cur.deck, aiDeck: table.deck, first: "coin", level: cur.level, mode: { kind: "cup", id: cur.id, round: table.round } }); } }, icon("play"), T("打这一轮")),
				h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "cup-drop", onclick: function () { App.confirm(T("放弃这场比赛？已经打完的对局还在战绩里。"), T("放弃"), true).then(function (ok) { if (ok) { core.cupDrop(); App.render(); } }); } }, T("放弃比赛"))));
		}
		body.appendChild(head);
		// the table
		const tbl = h("table", { class: "tbl lg-table" }, h("thead", null, h("tr", null, h("th", { class: "num", text: "#" }), h("th", { text: T("选手") }), h("th", { class: "num", text: T("胜负") }), h("th", { class: "num", title: T("对手的平均胜率"), text: T("对手胜率") }))));
		const tb = h("tbody");
		for (const r of st) tb.appendChild(h("tr", { class: r.i === 0 ? "me" : "", "data-player": String(r.i), "data-wins": String(r.w) },
			h("td", { class: "num", text: String(r.rank) }),
			h("td", null, h("b", { text: playerName(cur, r.i) }), h("small", { text: r.i === 0 ? (cur.name || App.deckName(cur.deck)) : App.deckName(cur.decks[r.i]) })),
			h("td", { class: "num", text: r.w + " - " + r.l }),
			h("td", { class: "num", text: r.w + r.l ? Math.round(r.omw * 100) + "%" : "—" })));
		tbl.appendChild(tb);
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: done ? T("最终排名") : T("排名") }), h("div", { class: "tbl-wrap" }, tbl),
			h("p", { class: "muted small", text: T("排名先比胜场；胜场相同，比对手们的平均胜率（每个对手至少按 25% 算）。") })));
		// the rounds: the one that is being played first, then the finished ones, the latest first
		const rounds = h("div", { class: "lg-rounds" });
		const pairRow = function (p, winner) {
			const side = function (i) { return h("span", { class: "lg-seat" + (winner === i ? " won" : "") + (i === 0 ? " me" : "") }, h("b", { text: playerName(cur, i) }), h("small", { text: App.deckName(cur.decks[i]) })); };
			return h("li", { class: "lg-pair" + (p[0] === 0 || p[1] === 0 ? " mine" : "") }, side(p[0]), h("i", { text: winner == null ? T("对") : (winner === p[0] ? "›" : "‹") }), side(p[1]));
		};
		if (!done) { const ul = h("ul", { class: "lg-pairs" }); for (const p of cur.pairs) ul.appendChild(pairRow(p, null)); rounds.appendChild(h("h3", { text: T("第 {0} 轮 · 对阵", cur.rounds.length + 1) })); rounds.appendChild(ul); }
		for (let k = cur.rounds.length - 1; k >= 0; k--) { const ul = h("ul", { class: "lg-pairs" }); for (const p of cur.rounds[k]) ul.appendChild(pairRow(p, p[2])); rounds.appendChild(h("h3", { text: T("第 {0} 轮 · 结果", k + 1) })); rounds.appendChild(ul); }
		body.appendChild(h("section", { class: "panel" }, h("h2", { text: T("每一轮") }), rounds));
	}
	if (all.past.length) {
		const ul = h("ul", { class: "lg-past" });
		for (const p of all.past) ul.appendChild(h("li", null, h("b", { text: T("第 {0} 名", p.rank) }), h("span", { text: T("{0} 胜 {1} 负 · {2} 人", p.w, p.l, p.size) }), h("span", { class: "lg-past-deck" }, App.levelChip(p.level), h("i", { text: p.name || App.deckName(p.deck) })), h("small", { text: App.fmtDate(p.t) })));
		body.appendChild(h("section", { class: "panel", "data-past": String(all.past.length) }, h("h2", { text: T("打完的比赛") }), ul));
	}
	return main;
};

// ------------------------------------------------------------------ for the other pages
// the two rows on the home page
App.leagueCard = function () {
	const g = core.gym(), badges = core.gymBadges(), cur = core.cup().cur;
	const stages = core.gymStages();
	const nextGym = stages.find(function (s) { return s.kind === "gym" && !g.badges[s.id]; });
	const gymSub = nextGym ? T("徽章 {0} / 8 · 下一位：{1}", badges, WHO[nextGym.id].name) : (g.run ? T("八枚徽章都有了 · 四天王已经赢了 {0} 位", g.run.won.length) : (g.hall.length ? T("八枚徽章都有了 · 进过 {0} 次殿堂", g.hall.length) : T("八枚徽章都有了 · 去挑战四天王")));
	let cupSub = T("8 人或 16 人的瑞士轮，打几轮排名次");
	if (cur) { const st = core.cupStandings(cur), mine = st.find(function (r) { return r.i === 0; }); cupSub = cur.pairs ? T("第 {0} / {1} 轮 · 现在 {2} 胜 {3} 负", cur.rounds.length + 1, core.cupRounds(cur.size), mine.w, mine.l) : T("打完了：第 {0} 名", mine.rank); }
	// Two cards, each with a picture of where things stand: the eight badges (the ones that are won shine), the
	// rounds of the tournament (won, lost, still to come).
	const link = function (href, pic, title, sub, key) { return h("a", { class: "lg-link lg-link-" + key, href: href, "data-league": key }, h("span", { class: "lg-link-pic" }, pic), h("span", { class: "lg-link-text" }, h("b", { text: title }), h("small", { text: sub })), icon("back", "lg-link-go")); };
	const row = h("span", { class: "lg-mini", "aria-hidden": "true" });
	for (const s of stages) if (s.kind === "gym") row.appendChild(badge(s, !!g.badges[s.id], 26));
	const pips = h("span", { class: "lg-pips", "aria-hidden": "true" });
	if (cur) {
		const n = core.cupRounds(cur.size);
		for (let r = 0; r < n; r++) {
			const mine = cur.rounds[r] ? cur.rounds[r].find(function (x) { return x[0] === 0 || x[1] === 0; }) : null;
			pips.appendChild(h("i", { class: "lg-pip" + (mine ? (mine[2] === 0 ? " won" : " lost") : (r === cur.rounds.length && cur.pairs ? " now" : "")) }));
		}
	} else pips.appendChild(icon("cup"));
	return h("section", { class: "lg-links" }, h("div", { class: "sec-head" }, h("h2", { text: T("更多玩法") })),
		h("div", { class: "lg-links-row" },
			link("#/gym", row, T("道馆挑战"), gymSub, "gym"),
			link("#/cup", pips, T("模拟比赛"), cupSub, "cup")));
};
// what a match in progress belongs to, in a few words (the home page)
App.leagueSaved = function (mode) {
	if (!mode) return "";
	if (mode.kind === "gym") return WHO[mode.stage] ? T("道馆挑战 · {0}", WHO[mode.stage].name) : "";
	return T("模拟比赛 · 第 {0} 轮", mode.round);
};
// when a match of one of the two ends: what to say on the result sheet, and where its button leads
//   out: what core.modeResult() answered (null: the match no longer belonged to anything)
App.leagueOver = function (mode, out) {
	if (!mode || !out) return null;
	if (out.kind === "gym") {
		const s = stageOf(out.stage), w = WHO[out.stage];
		let line = "";
		if (out.badge) line = T("拿到了{0}！现在 {1} / 8。", w.badge, out.badges);
		else if (out.hall) line = T("赢下了冠军，这副卡组进了殿堂！");
		else if (s && s.kind !== "gym") line = out.win ? T("赢下了{0}，这一轮继续。下一位在等你。", w.name) : T("输给了{0}：这一轮结束了，要从四天王的第一位重新开始。", w.name);
		else line = out.win ? T("又赢了{0}一次。", w.name) : T("这次没有赢下{0}，可以再来。", w.name);
		return { line: line, pic: out.badge && s ? h("span", { class: "lg-medal" }, badge(s, true, 104)) : (s ? avatar(s, 44) : null), label: T("回道馆"), go: "gym", cls: out.badge ? "lg-won lg-earn" : (out.hall ? "lg-won" : "") };
	}
	const line = out.done ? T("比赛打完了：第 {0} 名（{1} 胜 {2} 负）。", out.rank, out.w, out.l) : T("第 {0} 轮打完了，现在 {1} 胜 {2} 负，排在第 {3}。下一轮的对手已经排好。", out.round, out.w, out.l, out.rank);
	return { line: line, pic: null, label: T("回到比赛"), go: "cup", cls: out.done && out.rank === 1 ? "lg-won" : "" };
};
})();
