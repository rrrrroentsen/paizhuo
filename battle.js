// 牌桌 · battle: the table, the player's moves, every kind of prompt, the opponent's pacing.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon, clear = App.clear;
let core = null;
const HUMAN = 0, AI = 1;
const S = { match: null, sel: null, target: null, prompt: null, promptSheet: null, aiTimer: 0, stall: 0, logSeen: 0, legal: [], els: null, handIds: null, fresh: new Set(), overShown: false, lastTurnToast: -1, spot: 0, mounted: false,
	fx: null, shown: null, shownN: 0, actor: HUMAN, undoing: false, ended: null, overSheet: null, undoNote: null, pv: null, moreSheet: null };

App.initBattle = function (c) { core = c; };
App.battleActive = function () { return !!S.match; };
// The beginner's tutorial (tutor.js) is a match like any other on this table, but it is kept apart from "the match in
// progress": it has its own saved state, is never written to the records, and leaves an unfinished game alone.
function isTutor(m) { m = m || S.match; return !!(m && m.opts && m.opts.tutorial && App.tutor); }
function keep(m) { if (isTutor(m)) App.tutor.save(m); else core.saveCurrent(m); }
function tick() { if (App.tutor) App.tutor.tick(); }
App.savedMatch = function () {
	if (S.match && !S.match.over && !isTutor()) return { playerDeck: Number(S.match.opts.playerDeck), aiDeck: Number(S.match.opts.aiDeck), live: true };
	return core.loadCurrent();
};
App.dropSavedMatch = function () { if (!isTutor()) endMatch(); core.dropCurrent(); };
App.battleLeave = function () { S.mounted = false; stopAI(); closePrompt(); if (S.fx) S.fx.clear(); S.fx = null; S.shown = null; S.els = null; tick(); };
// for tutor.js: put a match of its own making on the table (the one that is there ends first: the engine can only
// run one at a time), end it again, and look at what the table is waiting for
App.battleOpen = function (make, resumed) {
	endMatch();
	const m = make();
	attach(m);
	if (resumed) S.logSeen = m.log.length;
	App.go("battle");
	return m;
};
App.battleEnd = function (onlyTutorial) { if (!onlyTutorial || isTutor()) endMatch(); tick(); };
App.battlePeek = function () { return { match: S.match, mounted: S.mounted, pend: S.pend, sel: S.sel, target: S.target, prompt: S.prompt, promptSheet: S.promptSheet, legal: S.legal, snap: S.snap, els: S.els, undoing: S.undoing }; };
// "undo the last step": do it, and what it would take back now ({ cut, kind, name, label } or null)
App.battleUndo = function () { undo(); };
App.battleUndoInfo = function () { const i = undoInfo(); return i ? Object.assign({ label: undoLabel(i) }, i) : null; };

function endMatch() {
	stopAI(); closePrompt();
	if (S.match) { try { S.match.dispose(); } catch (e) { /* ignore */ } }
	S.match = null; S.sel = null; S.target = null; S.legal = []; S.handIds = null; S.fresh = new Set(); S.overShown = false; S.logSeen = 0; S.logPainted = 0; S.stall = 0; S.lastTurnToast = -1;
	S.ended = null; S.overSheet = null; S.undoing = false;
	if (S.fx) S.fx.clear();
	S.shown = null; S.shownN = 0; S.actor = HUMAN;
	App.dropImages();
}
function attach(m) {
	S.match = m;
	m.on(function (ev) {
		// with animations on, the coin is shown on the table instead (fx.js)
		if (ev.type === "log" && ev.rec.kind === "coin" && S.mounted && !m.replaying && !(fxOn() && S.shown)) App.toast(T("投硬币：{0}", ev.rec.coin ? T("正面") : T("反面")), 1500, ev.rec.coin ? "good" : "plain");
	});
}
function playable(id) {
	const d = core.listDecks().find((x) => x.id === Number(id));
	if (!d) return T("找不到卡组");
	if (d.total !== 60) return T("「{0}」不是 60 张", d.name);
	const probs = core.validateDeck(core.deckJson(id));
	return probs.length ? T("「{0}」：{1}", d.name, probs[0]) : "";
}
App.startMatch = function (o) {
	let ai = Number(o.aiDeck);
	if (!ai) {
		const pool = core.listDecks().filter((d) => d.total === 60 && d.id !== Number(o.playerDeck));
		ai = pool[Math.floor(Math.random() * pool.length)].id;
	}
	const bad = playable(o.playerDeck) || playable(ai);
	if (bad) { App.toast(T("{0}，不能开局", bad), 3200, "bad"); return; }
	endMatch();
	const m = new core.Match({ playerDeck: Number(o.playerDeck), aiDeck: ai, first: o.first || "coin", seed: o.seed == null ? null : o.seed, level: core.levelOf(o.level == null ? core.prefs().level : o.level) });
	try { m.start(); } catch (e) { App.toast(T("开局失败：{0}", e && e.message ? e.message : e), 3500, "bad"); return; }
	attach(m);
	core.saveCurrent(m);
	App.go("battle");
};
App.resumeMatch = function () {
	if (S.match && !S.match.over && !isTutor()) { App.go("battle"); return; }
	const c = core.loadCurrent();
	if (!c) { App.toast(T("没有可以继续的对局")); App.render(); return; }
	const t = App.toast(T("正在恢复对局…"), 20000);
	setTimeout(function () {
		try {
			endMatch();
			const m = new core.Match({ playerDeck: c.playerDeck, aiDeck: c.aiDeck, first: c.first, seed: c.seed, level: c.level, legacy: !!c.legacy });
			m.start();
			const r = m.replay(c.journal);
			attach(m);
			S.logSeen = m.log.length;
			core.saveCurrent(m);
			t.remove();
			if (!r.complete) App.toast(T("只恢复到了第 {0} 步操作，从这里接着打", r.applied), 3500);
			App.go("battle");
		} catch (e) { t.remove(); core.dropCurrent(); App.toast(T("这局恢复不了，已放弃"), 3000, "bad"); App.render(); }
	}, 60);
};

// ------------------------------------------------------------------ view
App.views.battle = function () {
	const m = S.match;
	const els = {};
	const main = h("main", { class: "battle" });
	els.mat = h("div", { class: "b-mat", "aria-hidden": "true" });
	main.appendChild(els.mat);
	els.log = h("div", { class: "log" });
	main.appendChild(h("aside", { class: "b-side b-side-l" }, h("h2", { text: T("对战记录") }), els.log));
	const board = h("section", { class: "b-board" });
	els.top = h("div", { class: "b-top" });
	els.oppBench = h("div", { class: "b-row b-bench b-opp" });
	els.oppActive = h("div", { class: "b-row b-active b-opp" });
	els.mid = h("div", { class: "b-mid" });
	els.myActive = h("div", { class: "b-row b-active b-me" });
	els.myBench = h("div", { class: "b-row b-bench b-me" });
	els.bar = h("div", { class: "b-bar" });
	els.selbar = h("div", { class: "b-selbar", hidden: true });
	els.hand = h("div", { class: "b-hand" });
	els.spot = h("div", { class: "spot", hidden: true });
	els.fx = h("div", { class: "fx-layer", "aria-hidden": "true" });
	els.top.dataset.fx = "top";
	els.mid.dataset.fx = "mid";
	els.hand.dataset.fx = "myHand";
	board.appendChild(els.top); board.appendChild(els.oppBench); board.appendChild(els.oppActive); board.appendChild(els.mid);
	board.appendChild(els.myActive); board.appendChild(els.myBench); board.appendChild(els.bar);
	els.handwrap = h("div", { class: "b-handwrap" }, els.selbar, els.hand);
	board.appendChild(els.handwrap);
	board.appendChild(els.spot);
	board.appendChild(els.fx);
	els.board = board;
	main.appendChild(board);
	S.fx = window.PTCGFx ? window.PTCGFx.create({ board: board, layer: els.fx, me: HUMAN, speed: fxSpeed, cardEl: fxCard, backEl: function () { return App.cardBack("s", "fx-back"); }, chipEl: fxChip,
		text: function (key, b) { return core.zhText(fxText(key, b)); },             // names the engine has in English come out in Chinese, as everywhere else
		onError: function (e) { S.fxError = String(e && e.stack ? e.stack : e); } }) : null;
	S.shown = null;
	// A tap while a move is being shown skips to its end. What only looks at something (a card, a pile, the record,
	// the menu) then still opens, on the table as it now is; nothing that plays a card or ends the turn does.
	main.addEventListener("click", function (ev) {
		if (!S.fx || !S.fx.busy()) return;
		ev.stopPropagation(); ev.preventDefault();
		const sel = lookSelector(ev.target);
		S.fx.skip();
		const el = sel && !document.querySelector(".sheet-wrap:not(.out)") ? main.querySelector(sel) : null;
		if (el && !el.disabled) el.click();
	}, true);
	els.inspect = h("div", { class: "inspect" }, h("p", { class: "muted", text: T("把鼠标移到卡上，或点一张卡，这里会显示它的文字。") }));
	main.appendChild(h("aside", { class: "b-side b-side-r" }, h("h2", { text: T("卡牌") }), els.inspect));
	main.appendChild(h("div", { class: "rotate-note" }, h("b", { text: T("请把手机竖过来") }), h("span", { text: T("横着拿屏幕太矮，摆不下牌桌。") })));
	S.els = els; S.mounted = true; S.prompt = null; S.promptSheet = null; S.logPainted = 0; S.handIds = null;
	S.logSeen = Math.min(S.logSeen, m.log.length);
	setTimeout(function () { layout(); drive(); }, 0);
	return main;
};
// Card sizes on the table are computed here and handed to the stylesheet as pixel values, so the table fits any
// screen exactly and does not depend on how a browser resolves percentage heights.
const RATIO = 63 / 88;
// W, H: the board; fixed: the height of its three bars together; safeB: what the bottom edge of the screen keeps free
function sizes(W, H, fixed, safeB) {
	const pads = 10 + 12 + 12 + 10 + 20;                       // vertical padding of the five card rows
	const avail = Math.max(200, H - fixed - safeB - pads);
	const unit = avail / (1 + 1.65 + 1.65 + 1 + 1.45);
	let hb = unit, ha = unit * 1.65, hh = unit * 1.45;
	const gap = W >= 1000 ? 10 : 6;
	const maxBenchW = (W - 16 - 4 * gap) / 5;                 // five benched Pokémon must fit side by side
	if (hb * RATIO > maxBenchW) hb = maxBenchW / RATIO;
	const maxActiveW = W * 0.4;
	if (ha * RATIO > maxActiveW) ha = maxActiveW / RATIO;
	ha = Math.min(ha, 330); hb = Math.min(hb, 200);
	hh = Math.min(avail - 2 * ha - 2 * hb, 230, hh * 1.25);   // the hand takes what the table leaves, within reason
	return { ha: ha, hb: hb, hh: hh };
}
// The bar under the table has to hold whatever there is - counts with two digits, cards in the lost zone, the
// written-out "撤回" on a wide screen. It is made tighter one step at a time until nothing is cut off (app.css says
// what each step gives up; the last one is the undo button itself, which is also in the menu): ending the turn must
// never be the thing that does not fit.
const BAR_TIGHT = ["bar-t1", "bar-t2", "bar-t3", "bar-t4", "bar-t5", "bar-t6"];
function fitBar() {
	const bar = S.els && S.els.bar;
	if (!bar || !bar.firstChild) return;
	for (const c of BAR_TIGHT) bar.classList.remove(c);
	for (const c of BAR_TIGHT) { if (bar.scrollWidth <= bar.clientWidth) break; bar.classList.add(c); }
}
function layout() {
	const els = S.els;
	if (!els || !els.board) return;
	paintMat();
	fitBar();
	const H = els.board.clientHeight, W = els.board.clientWidth;
	if (!H || !W) return;
	const z = sizes(W, H, els.top.offsetHeight + els.mid.offsetHeight + els.bar.offsetHeight, parseFloat(getComputedStyle(els.handwrap).paddingBottom) || 0);
	const ha = z.ha, hb = z.hb, hh = z.hh;
	const st = els.board.style;
	st.setProperty("--ha", Math.floor(ha) + "px");
	st.setProperty("--hb", Math.floor(hb) + "px");
	st.setProperty("--hh", Math.floor(hh) + "px");
	st.setProperty("--fa", Math.max(8, Math.min(18, ha * RATIO * 0.105)).toFixed(1) + "px");
	st.setProperty("--fb", Math.max(8, Math.min(13, hb * RATIO * 0.15)).toFixed(1) + "px");
	st.setProperty("--fh", Math.max(8, Math.min(16, hh * RATIO * 0.105)).toFixed(1) + "px");
}
// The background under the whole battle screen: the one chosen for the deck the player is using, otherwise the one
// for every match (mat.js draws it). It is drawn again only when it, its settings or the size of the screen change.
function paintMat() {
	const els = S.els;
	if (!els || !els.mat || !App.mat || !S.match) return;
	const main = els.mat.parentNode;
	const W = main.clientWidth, H = main.clientHeight;
	if (!W || !H) return;
	const id = core.matOf(S.match.opts.playerDeck).id;
	const key = id + " " + W + "x" + H + " " + JSON.stringify(core.matAdj(id));
	if (els.matKey === key) return;
	els.matKey = key;
	main.classList.toggle("has-mat", App.mat.paint(els.mat, id, W, H).shown);
}
App.matChanged = function () { if (S.mounted) paintMat(); };
// A drawing of where things stand on a battle screen of the given size, for the screen that adjusts a background:
// the bars, the two fields, the hand. It uses the same sizes as the real table.
App.tableSketch = function (W, H) {
	const box = h("div", { class: "sk", "aria-hidden": "true" });
	const put = function (cls, x, y, w, hh) { box.appendChild(h("i", { class: cls, style: { left: x.toFixed(1) + "px", top: y.toFixed(1) + "px", width: Math.max(0, w).toFixed(1) + "px", height: Math.max(0, hh).toFixed(1) + "px" } })); };
	const edge = function (side) {                               // what the screen keeps free at its top / bottom edge
		const probe = h("div", { style: "position:fixed;left:0;top:0;width:0;visibility:hidden;height:env(safe-area-inset-" + side + ", 0px)" });
		document.body.appendChild(probe);
		const v = probe.offsetHeight || 0;
		probe.remove();
		return v;
	};
	const wide = W >= 1000 && H >= 560, top = edge("top"), bottom = edge("bottom");
	let bx = 0, bw = W;
	if (wide) {                                                  // record on the left, card text on the right, the table between them
		const room = W - 640;
		bw = Math.min(980, room); bx = 300 + (room - bw) / 2;
		put("sk-bar", 0, 0, 300, H); put("sk-bar", W - 340, 0, 340, H);
	}
	// (the strip between the two sides is two lines high in another language on a phone held upright: app.css)
	const mid = T.lang !== "zh" && W < 600 ? 50 : 32;
	const z = sizes(bw, H - top, 47 + mid + 47, bottom), gap = wide ? 10 : 6;
	const row = function (y, n, hh) {
		const w = hh * RATIO, x0 = bx + (bw - n * w - (n - 1) * gap) / 2;
		for (let i = 0; i < n; i++) put("sk-slot", x0 + i * (w + gap), y, w, hh);
	};
	let y = top;
	if (top) put("sk-bar", bx, 0, bw, top);
	put("sk-bar", bx, y, bw, 47); y += 47;
	row(y + 5, 5, z.hb); y += z.hb + 10;
	row(y + 6, 1, z.ha);
	const aw = z.ha * RATIO, sw = z.hb * RATIO;
	put("sk-slot", bx + bw / 2 + aw / 2 + (bw / 2 - aw / 2 - sw) / 2, y + 6 + (z.ha - z.hb) / 2, sw, z.hb);     // the Stadium, beside the opponent's Active Pokémon
	y += z.ha + 12;
	put("sk-bar", bx, y, bw, mid); y += mid;
	row(y + 6, 1, z.ha); y += z.ha + 12;
	row(y + 5, 5, z.hb); y += z.hb + 10;
	put("sk-bar", bx, y, bw, 47); y += 47;
	put("sk-hand", bx, y, bw, H - y);
	const hh = Math.min(z.hh, H - y - bottom - 18), hw = hh * RATIO;       // the hand starts at the left and takes what fits
	for (let x = bx + 10; hh > 0 && x + hw <= bx + bw - 4; x += hw + 6) put("sk-slot", x, y + 10, hw, hh);
	return box;
};
let layoutTimer = 0;
// a table that changes its size ends whatever is moving on it (also what began before the new sizes were worked out)
function onResize() { fxStop(); clearTimeout(layoutTimer); layoutTimer = setTimeout(function () { fxStop(); layout(); }, 80); }
document.addEventListener("visibilitychange", function () { if (document.hidden) fxStop(); });
window.addEventListener("resize", onResize);
window.addEventListener("orientationchange", onResize);

// ------------------------------------------------------------------ the loop
function stopAI() { if (S.aiTimer) { clearTimeout(S.aiTimer); S.aiTimer = 0; } }
function closePrompt() {
	if (S.moreSheet && !S.moreSheet.closed) S.moreSheet.close("done");               // (a card of the choice that is being read)
	S.moreSheet = null; S.pv = null;
	if (S.promptSheet && !S.promptSheet.closed) S.promptSheet.close("done");
	S.promptSheet = null; S.prompt = null;
}
function drive() {
	const m = S.match;
	if (!m || !S.mounted || S.undoing) return;
	let p;
	try { p = m.pending(); } catch (e) { m.error = e; p = { type: "error" }; }
	S.pend = p;
	S.legal = p.type === "main" ? m.legal() : [];
	// what happened is shown first (fx.js); a choice, the end of the game or the opponent's next move wait for that
	if (!animate(m, p)) { paint(); proceed(m, p, false); }
}
function proceed(m, p, told) {
	if (S.match !== m || !S.mounted || S.undoing) return;
	if (m.error) { showBroken(); return; }
	if (p.type === "over") { finish(); return; }
	if (p.type === "prompt") { showPrompt(p.prompt); return; }
	closePrompt();
	tick();
	if (p.type === "main") {
		const turn = m.gsm.game_state.turn_number;
		if (S.lastTurnToast !== turn) {
			S.lastTurnToast = turn;
			if (!told) App.toast(T("轮到你了 · 第 {0} 回合", turn), 1400, "act");
			if (core.prefs().vibrate && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* ignore */ } }
		}
		return;
	}
	scheduleAI();
}
// ------------------------------------------------------------------ animations
function fxOn() { return !!(S.fx && App.animOn()); }
// where a tap landed, if it is on something that only looks: how to find the same thing again once the table is redrawn
function lookSelector(t) {
	if (!t || !t.closest) return "";
	const slot = t.closest("[data-slot]");
	if (slot) return slot.classList.contains("can-target") ? "" : '[data-slot="' + slot.dataset.slot + '"]';
	const card = t.closest(".hand-card[data-card]");
	if (card) return '.hand-card[data-card="' + card.dataset.card + '"]';
	if (t.closest(".stadium")) return ".stadium";
	const pile = t.closest(".count-btn[data-fx]");
	if (pile) return '.count-btn[data-fx="' + pile.dataset.fx + '"]';
	if (t.closest(".lastlog")) return ".lastlog";
	if (t.closest(".b-top > .btn-icon")) return ".b-top > .btn-icon";
	if (t.closest(".bar-btns .only-narrow")) return ".bar-btns .only-narrow";
	return "";
}
// for the tests: is something being shown, did the animation code trip
App.fxState = function () { return { on: fxOn(), busy: !!(S.fx && S.fx.busy()), active: !!(S.fx && S.fx.active()), error: S.fxError || "" }; };
function fxStop() { if (S.fx && !S.fx.skip()) S.fx.clear(); }
App.fxSkip = function () { if (!S.fx || !S.fx.busy()) return false; S.fx.skip(); return true; };
// the player touched something: what is still moving is put where it belongs, then the table is drawn afresh
function repaint() { fxStop(); paint(); }
function fxSpeed() { return [1.45, 1, 0.6][core.prefs().aiSpeed] || 1; }
function fxCard(card, size) {
	let print = card.print;
	if (!print && S.match) print = core.skinsFor(S.match.opts.aiDeck, card.uid, 4)[0] || null;
	return App.cardEl({ uid: card.uid, print: print, id: card.id }, { size: size === "show" ? "m" : "s", key: "fx" });
}
function fxChip(kind, card) {
	const c = core.card(card.uid);
	if (kind === "tool") return h("div", { class: "fx-en fx-en-tool" }, h("i", { class: "mk mk-tool", text: T("具") }));
	const basic = c && c.card_type === "Basic Energy";
	return h("div", { class: "fx-en" }, basic ? App.energy(String(c.energy_provides || "C").charAt(0)) : h("span", { class: "en en-sp", text: T("特") }));
}
const SHOW_ZH = { stadium: T("竞技场"), tool: T("宝可梦道具"), pokemon: T("放到备战区"), evolve: T("进化"), energy: T("附着能量") };
function fxText(key, b) {
	switch (key) {
		case "show": { const c = core.card(b.card.uid); return T("对手 · {0}", SHOW_ZH[b.tag] || (c && App.KIND_ZH[c.card_type]) || T("使用")); }
		case "ability": return T("特性 · {0}", b.name);
		case "stadiumUse": return b.name ? T("竞技场 · {0}", b.name) : T("竞技场");          // (a name goes into T() on its own: only then is it put into the language in use)
		case "attack": return b.name;
		case "ko": return T("昏厥");
		case "retreat": return T("撤退¦动作");
		case "survive": return b.name ? T("{0} · 没有昏厥", b.name) : T("没有昏厥");
		case "coin": return T("投硬币");
		case "heads": return T("正");
		case "tails": return T("反");
		case "status": return App.STATUS_FULL[b] || App.STATUS_ZH[b] || String(b);
		case "discard": return T("对手弃掉");
		case "reveal": return T("对手拿到手牌");
		case "banner": return b.who === HUMAN ? T("你的回合 · 第 {0} 回合", b.turn) : T("对手的回合");
	}
	return "";
}
// Plans and starts the animation of what has changed since the table was last painted. Returns false when there is
// nothing to show (the caller paints and goes on), otherwise true: the game goes on from here when it may.
function animate(m, p) {
	if (!fxOn() || !S.shown || m.error || m.replaying || document.hidden) return false;
	let plan = null;
	try {
		const next = window.PTCGFx.lite(m.snapshot(), HUMAN);
		const recs = m.log.filter(function (r) { return r.n > S.shownN; });
		plan = window.PTCGFx.plan(S.shown, next, recs, { me: HUMAN, actor: S.actor });
	} catch (e) { S.fxError = String(e && e.stack ? e.stack : e); plan = null; }
	if (!plan || plan.empty) return false;
	// What the opponent did is watched to the end before the opponent goes on, and until the table is right before
	// the player may act. The player's own moves hold nothing up: the table is right at once and the rest plays on
	// top of it - except an attack or an ability, whose outcome is shown before a choice or the result comes up.
	let wait = "apply";
	if (p.type === "ai") wait = "all";
	else if (S.actor === HUMAN && (p.type === "main" || (p.type === "prompt" && !plan.pre.length))) wait = "none";
	const told = plan.post.some(function (b) { return b.t === "banner" && b.who === HUMAN; });      // the table itself says that it is the player's turn
	S.fx.play(plan, { paint: paint, done: function () { proceed(m, p, told); }, wait: wait });
	return true;
}
function scheduleAI(fast) {
	if (S.aiTimer || !S.match) return;
	// with animations on, showing each move is the pause; without, the pause is all there is to see it by
	const delay = fast ? 0 : (fxOn() ? [200, 120, 50] : [1050, 620, 200])[core.prefs().aiSpeed] || (fxOn() ? 120 : 620);
	S.aiTimer = setTimeout(function () {
		S.aiTimer = 0;
		const m = S.match;
		if (!m || !S.mounted || S.undoing) return;
		const before = m.log.length;
		let ok = false;
		try { ok = m.stepAI(); } catch (e) { m.error = e; }
		if (!ok && !m.error && !m.over) { S.stall++; if (S.stall > 4) { showStuck(); return; } } else S.stall = 0;
		const quiet = m.log.length === before;
		S.actor = AI;
		const p = m.error ? { type: "error" } : m.pending();
		if (quiet && p.type === "ai" && !m.error) { S.pend = p; scheduleAI(true); return; }       // nothing visible happened: don't make the player wait
		drive();
	}, delay);
}
function showStuck() {
	const m = S.match, back = !!undoInfo();
	App.sheet({ title: T("对手卡住了"), className: "sheet-stuck", closable: false, modal: true, body: h("p", { class: "confirm-text", text: back ? T("电脑对手在这一步没法继续。可以强制结束它的回合接着打，可以撤回自己的上一步、换一种做法，也可以直接结束这一局（不记入战绩）。") : T("电脑对手在这一步没法继续。可以强制结束它的回合接着打，或者直接结束这一局（不记入战绩）。") }),
		buttons: [
			{ label: T("结束这一局"), kind: "plain", onClick: function (s) { s.close(); abandon(); } },
			back ? { label: T("撤回上一步"), kind: "plain", icon: "undo", onClick: function (s) { s.close(); undo(); } } : null,
			{ label: T("强制结束对手回合"), kind: "primary", grow: true, onClick: function (s) {
				s.close(); S.stall = 0;
				try { m.bridge._reset_effect_interaction(); m.clearPrompt(); m.gsm.end_turn(AI); } catch (e) { m.error = e; }
				drive();
			} },
		].filter(Boolean) });
}
function showBroken() {
	const m = S.match;
	const msg = String(m.error && m.error.message ? m.error.message : m.error || "");
	stopAI(); closePrompt();
	const back = !!undoInfo();
	App.sheet({ title: T("这一局出错了"), className: "sheet-broken", closable: false, modal: true, body: [h("p", { class: "confirm-text", text: back ? T("规则引擎在处理这一步时出了错。可以回到出错之前，换一种做法接着打；也可以回首页，放弃这一局（不记入战绩）。") : T("规则引擎在处理这一步时出了错，这一局没法继续，不会记入战绩。") }), h("p", { class: "muted small mono", text: msg.slice(0, 300) })],
		buttons: [back ? { label: T("回到出错之前"), kind: "plain", icon: "undo", onClick: function (s) { s.close(); undo(); } } : null,
			{ label: T("回首页"), kind: "primary", grow: true, onClick: function (s) { s.close(); abandon(); } }].filter(Boolean) });
}
// the match on the table is given up for good (it cannot go on)
function abandon() {
	if (isTutor()) { endMatch(); App.tutor.drop(); } else App.dropSavedMatch();
	App.go("");
}
function finish() {
	const m = S.match;
	stopAI(); closePrompt();
	if (S.overShown) return;
	S.overShown = true;
	const res = m.result();
	if (isTutor(m)) { tick(); App.tutor.over(m, res); return; }           // the lesson: no record, no colour
	const st = m.gsm.game_state;
	const level = m.level;
	const before = core.progress(m.opts.playerDeck);
	S.ended = { rec: null, mark: null };
	if (!m.conceded || st.turn_number > 0) {
		S.ended.mark = core.recordMark(m.opts.playerDeck);
		core.addRecord(S.ended.rec = { t: Date.now(), me: Number(m.opts.playerDeck), ai: Number(m.opts.aiDeck), meName: App.deckName(m.opts.playerDeck), aiName: App.deckName(m.opts.aiDeck), win: res.win, turns: res.turns, reason: App.zhResult(res.win, res.reason), raw: String(res.reason || ""), first: st.first_player_index === HUMAN, level: level });
	}
	core.dropCurrent();
	const lit = res.win && before.wins[level - 1] === 0 && core.progress(m.opts.playerDeck).wins[level - 1] > 0;      // this win lit a colour
	const opts = { playerDeck: Number(m.opts.playerDeck), aiDeck: Number(m.opts.aiDeck), first: m.opts.first, level: level };
	const seed = m.seed;
	const L = App.levelInfo(level);
	S.overSheet = App.sheet({ title: res.win ? T("你赢了") : T("这局输了"), sub: T("{0} · 共 {1} 回合", App.zhResult(res.win, res.reason), res.turns), closable: false, modal: true, peek: true, pillLabel: T("回到结算"), className: "sheet-over " + (res.win ? "win" : "lose"),
		body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? T("胜") : T("负") }), h("p", { text: T("{0}  对  {1}", App.deckName(opts.playerDeck), App.deckName(opts.aiDeck)) }),
			h("p", { class: "over-lv" }, T("对手水平 "), App.levelChip(level, L.name + " · " + L.word)),
			lit ? h("p", { class: "over-lit lv" + level }, T.nodes("「{0}」点亮了{1}！", App.deckName(opts.playerDeck), App.levelChip(level))) : null,
			h("p", { class: "over-marks" }, T("这副卡组 "), App.deckMarks(opts.playerDeck)),
			// the last step can still be taken back: this result is then struck from the records, and the match goes on
			undoInfo() ? h("p", { class: "over-undo" }, undoButton("btn btn-ghost btn-sm btn-undo", T("撤回上一步，接着打"))) : null),
		buttons: [
			{ label: T("回首页"), kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go(""); } },
			{ label: T("同样的起手再打"), kind: "plain", onClick: function (s) { s.close(); App.startMatch(Object.assign({ seed: seed }, opts)); } },
			{ label: T("再来一局"), kind: "primary", grow: true, onClick: function (s) { s.close(); App.startMatch(opts); } },
		] });
}
function zh(text) { return App.zhMsg(text); }

// ------------------------------------------------------------------ painting
function paint() {
	const m = S.match, els = S.els;
	if (!m || !els) return;
	const snap = m.snapshot();
	S.snap = snap;
	if (window.PTCGFx) { S.shown = window.PTCGFx.lite(snap, HUMAN); S.shownN = m.logCount || 0; }
	const me = snap.players[HUMAN], opp = snap.players[AI];
	const myTurn = S.pend && S.pend.type === "main";

	// opponent bar
	clear(els.top);
	els.top.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": T("菜单"), onclick: openMenu }, icon("menu")));
	els.top.appendChild(h("div", { class: "who" }, h("b", null, T("对手 · "), App.levelChip(snap.level)), h("span", { text: snap.deckNames[AI] })));
	els.top.appendChild(h("div", { class: "counts" },
		h("span", { class: "count", title: T("对手手牌"), "data-fx": "oppHand" }, App.cardBack("xs"), String(opp.handCount)),
		h("span", { class: "count", title: T("对手牌库"), "data-fx": "oppDeck" }, h("i", { class: "pile" }), String(opp.deckCount)),
		h("button", { type: "button", class: "count count-btn", title: T("对手弃牌区"), "data-fx": "oppDiscard", onclick: function () { showPile(T("对手的弃牌区"), opp.discard); } }, h("i", { class: "pile pile-d" }), String(opp.discard.length)),
		opp.lost.length ? h("button", { type: "button", class: "count count-btn", onclick: function () { showPile(T("对手的放逐区"), opp.lost); } }, h("i", { class: "pile pile-l" }), String(opp.lost.length)) : null));
	els.top.appendChild(prizes(opp, T("对手的奖赏卡"), "oppPrizes"));

	// table
	const targets = S.target ? new Set(S.target.acts.map((a) => a.slotKey)) : null;
	fillBench(els.oppBench, opp, null, AI);
	fillActive(els.oppActive, opp, snap, null, true);
	fillActive(els.myActive, me, snap, targets, false);
	fillBench(els.myBench, me, targets, HUMAN);

	// middle strip
	clear(els.mid);
	const turnText = snap.phase === "SETUP" ? T("准备阶段") : T("第 {0} 回合 · {1}", snap.turn, snap.current === HUMAN ? T("你的回合") : T("对手的回合"));
	els.mid.appendChild(h("span", { class: "turn " + (snap.current === HUMAN ? "mine" : "theirs"), text: turnText }));
	if (snap.current === HUMAN && snap.phase !== "SETUP") {
		els.mid.appendChild(h("span", { class: "flags" },
			h("i", { class: snap.flags.energy ? "used" : "", text: T("能量") }), h("i", { class: snap.flags.supporter ? "used" : "", text: T("支援者") }), h("i", { class: snap.flags.retreat ? "used" : "", text: T("撤退¦动作") })));
	}
	const last = m.log.length ? m.log[m.log.length - 1] : null;
	els.mid.appendChild(h("button", { type: "button", class: "lastlog", onclick: showLog }, last ? zh(last.text) : T("对战开始")));

	// my bar
	clear(els.bar);
	els.bar.appendChild(prizes(me, T("我的奖赏卡"), "myPrizes"));
	els.bar.appendChild(h("div", { class: "counts" },
		h("span", { class: "count", title: T("我的牌库"), "data-fx": "myDeck" }, h("i", { class: "pile" }), String(me.deckCount)),
		h("button", { type: "button", class: "count count-btn", title: T("我的弃牌区"), "data-fx": "myDiscard", onclick: function () { showPile(T("我的弃牌区"), me.discard); } }, h("i", { class: "pile pile-d" }), String(me.discard.length)),
		me.lost.length ? h("button", { type: "button", class: "count count-btn", onclick: function () { showPile(T("我的放逐区"), me.lost); } }, h("i", { class: "pile pile-l" }), String(me.lost.length)) : null));
	const canAttack = myTurn && S.legal.some((a) => a.kind === "attack" || a.kind === "granted_attack");
	els.bar.appendChild(h("div", { class: "bar-btns" },
		h("button", { type: "button", class: "btn btn-ghost btn-sm only-narrow", "aria-label": T("对战记录"), onclick: showLog }, icon("log")),
		undoButton("btn btn-plain btn-sm btn-undo"),
		h("button", { type: "button", class: "btn btn-sm " + (canAttack ? "btn-attack" : "btn-plain"), "data-act": "attacks", disabled: myTurn && me.active ? null : true, onclick: function () { if (S.snap.players[HUMAN].active) showSlot(S.snap.players[HUMAN].active, true); } }, T("招式")),
		h("button", { type: "button", class: "btn btn-sm btn-end", "aria-label": T("结束回合"), disabled: myTurn ? null : true, onclick: endTurn }, h("span", null, T.nodes("结束{0}¦结束回合按钮", h("span", { class: "end-long", text: T("回合¦结束回合按钮里窄屏不显示的后半") }))))));
	fitBar();

	paintHand(me, myTurn);
	paintSel(myTurn);
	paintLog();
	tick();
}
function prizes(p, label, fx) {
	const box = h("div", { class: "prizes", title: label, "aria-label": T("{0}：还剩 {1} 张", label, p.prizeCount), "data-fx": fx });
	for (let i = 0; i < p.prizes.length; i++) box.appendChild(h("i", { class: p.prizes[i] ? "on" : "" }));
	box.appendChild(h("b", { text: String(p.prizeCount) }));
	return box;
}
function energyLetters(sv) {
	return sv.energies.map(function (e) { const c = core.card(e.uid); return c && c.card_type === "Basic Energy" ? (c.energy_provides || "C") : "*"; });
}
function slotEl(sv, big, targets) {
	const isTarget = targets && targets.has(sv.key);
	const el = h("button", { type: "button", class: "slot" + (big ? " slot-a" : " slot-b") + (isTarget ? " can-target" : "") + (targets && !isTarget ? " dim" : "") + (sv.hp <= 0 ? " ko" : ""), "data-slot": String(sv.key), onclick: function () { tapSlot(sv); } });
	el.addEventListener("mouseenter", function () { inspect(sv.top); });
	el.appendChild(App.cardEl(sv.top, { size: big ? "a" : "b", key: "board" }));
	const ratio = sv.maxHp > 0 ? Math.max(0, Math.min(1, sv.hp / sv.maxHp)) : 0;
	el.appendChild(h("span", { class: "slot-hp " + (ratio <= 0.34 ? "low" : (ratio <= 0.67 ? "mid" : "ok")) }, h("b", { text: sv.hp + "/" + sv.maxHp }), h("i", { style: { width: Math.round(ratio * 100) + "%" } })));
	const letters = energyLetters(sv);
	if (letters.length) {
		const row = h("span", { class: "slot-en" });
		letters.slice(0, 7).forEach(function (l) { row.appendChild(l === "*" ? h("span", { class: "en en-sp sm", text: T("特") }) : App.energy(l, "sm")); });
		if (letters.length > 7) row.appendChild(h("span", { class: "more", text: "+" + (letters.length - 7) }));
		el.appendChild(row);
	}
	const marks = h("span", { class: "slot-marks" });
	if (sv.tools.length) marks.appendChild(h("i", { class: "mk mk-tool", text: T("具") }));
	for (const st of sv.status) marks.appendChild(h("i", { class: "mk mk-st mk-" + st, text: App.STATUS_ZH[st] || "?" }));
	if (sv.stack.length > 1) marks.appendChild(h("i", { class: "mk mk-stack", text: String(sv.stack.length) }));
	if (marks.firstChild) el.appendChild(marks);
	return el;
}
// every spot of the table carries its name (data-cell), so the animations know where a Pokémon that is about to come will stand
function fillBench(box, p, targets, who) {
	clear(box);
	p.bench.forEach(function (sv, i) { const el = slotEl(sv, false, targets); el.dataset.cell = who + ":" + i; box.appendChild(el); });
	for (let i = p.bench.length; i < 5; i++) box.appendChild(h("span", { class: "slot slot-b slot-empty", "data-cell": who + ":" + i }));
}
function fillActive(box, p, snap, targets, isOpp) {
	clear(box);
	const side = h("div", { class: "b-aside" });
	const stad = snap.stadium;
	if (isOpp) {
		side.appendChild(h("span", { class: "zone-label", text: T("竞技场") }));
		if (stad) {
			const b = h("button", { type: "button", class: "stadium", "data-fx": "stadium", onclick: function () { showStadium(stad); } }, App.cardEl(stad, { size: "b", key: "board" }));
			b.addEventListener("mouseenter", function () { inspect(stad); });
			if (S.legal.some((a) => a.kind === "use_stadium_effect")) b.classList.add("can-use");
			side.appendChild(b);
		} else side.appendChild(h("span", { class: "slot slot-b slot-empty", "data-fx": "stadium" }));
	}
	box.appendChild(h("div", { class: "b-aside b-aside-pad" }));
	const cell = (isOpp ? AI : HUMAN) + ":a";
	if (p.active) { const el = slotEl(p.active, true, targets); el.dataset.cell = cell; box.appendChild(el); }
	else box.appendChild(h("span", { class: "slot slot-a slot-empty", "data-cell": cell }, h("small", { text: T("战斗场") })));
	box.appendChild(side);
}
const HAND_ORDER = { Pokemon: 0, Supporter: 1, Item: 2, Tool: 3, Stadium: 4, "Special Energy": 5, "Basic Energy": 6 };
function paintHand(me, myTurn) {
	const els = S.els;
	const ids = new Set(me.hand.map((c) => c.id));
	if (S.handIds) { for (const id of ids) if (!S.handIds.has(id)) S.fresh.add(id); }
	for (const id of Array.from(S.fresh)) if (!ids.has(id)) S.fresh.delete(id);
	S.handIds = ids;
	const keepScroll = els.hand.scrollLeft;
	clear(els.hand);
	const cards = me.hand.slice().sort(function (a, b) { return (HAND_ORDER[a.type] === undefined ? 9 : HAND_ORDER[a.type]) - (HAND_ORDER[b.type] === undefined ? 9 : HAND_ORDER[b.type]) || a.name.localeCompare(b.name, "zh") || a.id - b.id; });
	if (!cards.length) els.hand.appendChild(h("p", { class: "muted hand-empty", text: T("没有手牌") }));
	const usable = new Set(S.legal.filter((a) => a.cardId != null && a.kind !== "use_stadium_effect").map((a) => a.cardId));
	for (const cv of cards) {
		const b = h("button", { type: "button", class: "hand-card" + (usable.has(cv.id) ? " playable" : "") + (S.sel && S.sel.id === cv.id ? " sel" : "") + (S.fresh.has(cv.id) ? " fresh" : ""), "data-card": String(cv.id), onclick: function () { tapHand(cv); } }, App.cardEl(cv, { size: "h", key: "hand" }));
		b.addEventListener("mouseenter", function () { inspect(cv); });
		els.hand.appendChild(b);
	}
	els.hand.scrollLeft = keepScroll;
	els.hand.dataset.count = String(cards.length);
}
const ACT_HINT = { attach_energy: T("点一只自己的宝可梦，把能量附着上去"), attach_tool: T("点一只自己的宝可梦，把道具装上去"), evolve: T("点要进化的那只宝可梦") };
function paintSel(myTurn) {
	const els = S.els, bar = els.selbar, m = S.match;
	clear(bar);
	if (!S.sel) { bar.hidden = true; return; }
	bar.hidden = false;
	const cv = S.sel.view;
	const acts = S.legal.filter((a) => a.cardId === cv.id && a.kind !== "use_stadium_effect");
	const direct = acts.filter((a) => !a.slot);
	const text = h("div", { class: "sel-text" }, h("b", { text: cv.name }));
	let hint = "";
	if (!myTurn) hint = S.pend && S.pend.type === "prompt" ? T("先完成当前的选择") : T("现在是对手的回合");
	else if (!acts.length) hint = zh(m.whyNot(cv.ref)) || T("这张卡现在用不了");
	else if (S.target) hint = ACT_HINT[S.target.acts[0].kind] || T("点目标");
	if (hint) text.appendChild(h("span", { text: hint }));
	bar.appendChild(text);
	for (const a of direct) {
		const label = a.kind === "play_basic_to_bench" ? T("放到备战区") : (a.kind === "play_stadium" ? T("放出竞技场") : T("使用"));
		bar.appendChild(h("button", { type: "button", class: "btn btn-primary btn-sm", "data-act": a.kind, onclick: function () { doAct(a); } }, label));
	}
	bar.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.showCard(cv); } }, T("详情")));
	bar.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": T("取消选择"), onclick: function () { S.sel = null; S.target = null; repaint(); } }, icon("close")));
}
function paintLog() {
	const m = S.match, box = S.els.log;
	if (!box) return;
	const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
	if (box.childElementCount > m.log.length + 60 || S.logPainted > m.log.length) { clear(box); S.logPainted = 0; S.logTurn = -1; }
	for (let i = S.logPainted || 0; i < m.log.length; i++) logLine(box, m.log[i]);
	S.logPainted = m.log.length;
	if (near) box.scrollTop = box.scrollHeight;
	// show the card the opponent has just played in the open
	if (m.log.length > S.logSeen) {
		for (let i = m.log.length - 1; i >= S.logSeen; i--) {
			const r = m.log[i];
			if (r.player === AI && r.uid && ["play_trainer", "play_stadium", "play_tool", "evolve", "play_pokemon"].indexOf(r.kind) >= 0) { if (!fxOn()) spotlight(r); break; }
		}
		S.logSeen = m.log.length;
	}
}
function logLine(box, r) {
	if (r.kind === "turn_start") box.appendChild(h("div", { class: "log-turn " + (r.player === HUMAN ? "mine" : "theirs"), text: T("第 {0} 回合 · {1}", r.turn, r.player === HUMAN ? T("你") : T("对手")) }));
	const cls = r.kind === "coin" ? "coin" : (r.kind === "knockout" || r.kind === "game_end" ? "strong" : (r.kind === "attack" || r.kind === "damage_dealt" ? "atk" : ""));
	box.appendChild(h("div", { class: "log-line " + (r.player === HUMAN ? "mine" : (r.player === AI ? "theirs" : "sys")) + (cls ? " " + cls : ""), text: zh(r.text) }));
}
function spotlight(r) {
	const el = S.els && S.els.spot;
	if (!el) return;
	clear(el);
	const m = S.match;
	const count = 4;
	const print = core.skinsFor(m.opts.aiDeck, r.uid, count)[0];
	el.appendChild(App.cardEl({ uid: r.uid, print: print }, { size: "m", key: "spot" }));
	el.appendChild(h("span", { text: zh(r.text) }));
	el.hidden = false;
	el.classList.remove("go");
	void el.offsetWidth;
	el.classList.add("go");
	const my = ++S.spot;
	setTimeout(function () { if (S.spot === my && S.els && S.els.spot === el) el.hidden = true; }, [1700, 1300, 800][core.prefs().aiSpeed] || 1300);
}
function inspect(view) {
	const box = S.els && S.els.inspect;
	if (!box || !view || !view.uid || box.offsetParent === null) return;
	if (box.dataset.uid === view.uid) return;
	box.dataset.uid = view.uid;
	clear(box);
	box.appendChild(App.cardText(view.uid));
}

// ------------------------------------------------------------------ the player's moves
function tapHand(cv) {
	inspect(cv);
	if (S.sel && S.sel.id === cv.id) { S.sel = null; S.target = null; repaint(); return; }
	S.sel = { id: cv.id, view: cv };
	const withSlot = S.legal.filter((a) => a.cardId === cv.id && a.slot && a.kind !== "use_stadium_effect");
	S.target = withSlot.length ? { acts: withSlot } : null;
	repaint();
}
function tapSlot(sv) {
	inspect(sv.top);
	if (S.target) {
		const a = S.target.acts.find((x) => x.slotKey === sv.key);
		if (a) { doAct(a); return; }
		S.sel = null; S.target = null; repaint();
		return;
	}
	showSlot(sv, false);
}
function doAct(a) {
	const m = S.match;
	if (!m || S.undoing) return;
	S.sel = null; S.target = null;
	S.fresh.clear();                       // the "new" marks have done their job once the player moves on
	S.actor = HUMAN;
	const ok = m.act(a);
	if (!ok && !m.error) {
		const f = m.takeFailure();
		App.toast(f && f.reason ? T("没有成功：{0}", zh(f.reason)) : T("这一步现在做不了"), 2600, "bad");
	} else m.takeFailure();
	keep(m);
	drive();
}
// ------------------------------------------------------------------ undo the last step
// What can be taken back now: { cut, kind, name } or null. A step is one thing the player decided (core.js, Match).
// In the lesson only the part the player plays alone can be taken back, never the steps the coach led.
function undoInfo() {
	const m = S.match;
	if (!m || S.undoing || !m.lastStep) return null;
	let info = null;
	try { info = m.error ? (m.journal.length ? { cut: m.journal.length, kind: "error", name: "" } : null) : m.lastStep(); } catch (e) { info = null; }
	if (!info) return null;
	// the lesson: only what the player did after the coach let go, and not once it is over
	if (isTutor(m)) { const st = App.tutor.status(); if (m.over || st.guided || st.freeAt == null || info.cut < st.freeAt) return null; }
	return info;
}
function undoLabel(w) {
	const name = w.name ? T("「{0}」", core.zhText(String(w.name))) : "";
	switch (w.kind) {
		case "attach_energy": return T("贴{0}", name || T("能量"));
		case "attach_tool": return T("贴道具{0}", name);
		case "play_basic_to_bench": return T("把{0}放到备战区", name || T("宝可梦"));
		case "evolve": return T("进化成{0}", name || T("下一阶"));
		case "play_trainer": return T("使用{0}", name || T("训练家"));
		case "play_stadium": return T("放出竞技场{0}", name);
		case "use_stadium_effect": return T("使用竞技场{0}的效果", name);
		case "use_ability": return T("特性{0}", name);
		case "retreat": return T("撤退¦动作");
		case "attack": case "granted_attack": return T("招式{0}", name);
		case "end_turn": return T("结束回合");
		case "concede": return T("认输");
		case "error": return T("出错的那一步");
		case "choice:setup_active": return T("选出战的宝可梦");
		case "choice:setup_bench": return T("选备战宝可梦");
		case "choice:starting_player_choice": return T("选先攻还是后攻");
		case "choice:mulligan_extra_draw": return T("选要不要多抽牌");
		case "choice:send_out": return T("选谁上战斗场");
		case "choice:take_prize": return T("拿奖赏卡");
		default: return T("上一个选择");
	}
}
function undoButton(cls, label) {
	const info = undoInfo();
	return h("button", { type: "button", class: cls, "data-act": "undo", "aria-label": T("撤回上一步"), title: info ? T("撤回上一步：{0}", undoLabel(info)) : T("撤回上一步"), disabled: info ? null : true, onclick: undo },
		icon("undo"), h("span", { text: label || T("撤回") }));
}
// The match on the table is given up and played again from its record up to where the last step began (core.rewind):
// the table is then exactly as it was when the player made that decision. A match that had ended goes on again,
// and the record it wrote is struck; a match that broke goes back to before the step that broke it.
function undo() {
	const m = S.match;
	if (!m || S.undoing) return;
	const info = undoInfo();
	if (!info) { App.toast(isTutor(m) && m.journal.length ? T("教练带着走的这一段不能撤回") : T("没有可以撤回的操作"), 1800); return; }
	S.undoing = true;
	stopAI(); closePrompt();
	if (S.overSheet && !S.overSheet.closed) S.overSheet.close("undo");
	if (S.fx) S.fx.clear();
	// what is still being said about moves that are now taken back goes with them: the notes, the card the opponent has just played
	App.clearToasts();
	if (S.els && S.els.spot) { S.els.spot.hidden = true; S.spot++; }
	const ended = S.ended, broke = !!m.error;
	const note = App.toast(T("正在撤回…"), 20000, "now");
	// Setting the match up again takes the page for itself (up to a second or two late in a game), so it begins only
	// when the note has really been drawn: two frames on. A page that is not being drawn at all (in the background)
	// does not wait for that.
	let begun = false;
	const begin = function () {
		if (begun) return;
		begun = true;
		if (S.match !== m) { note.remove(); S.undoing = false; return; }       // the match was ended in the meantime: nothing is brought back
		let res = null;
		try {
			res = broke ? core.rewind(m, info.cut) : core.rewind(m);
			// broke again on the way back to that point: the step before it is what breaks the opponent
			if (res && res.match.error && res.match.lastStep()) res = core.rewind(res.match);
		} catch (e) { res = null; }
		note.remove();
		S.undoing = false;
		if (!res || !res.match || res.match.error) {
			// the old match is gone and could not be set up again: what was saved is all there is
			if (res && res.match) { try { res.match.dispose(); } catch (e) { /* ignore */ } }
			S.match = null;
			endMatch();
			App.toast(T("撤回没有成功"), 2600, "bad");
			if (isTutor(m)) { App.go(""); return; }
			if (core.loadCurrent()) App.resumeMatch(); else App.go("");
			return;
		}
		if (ended && ended.rec) core.takeBackRecord(ended.rec, ended.mark);
		const m2 = res.match;
		S.match = null; S.sel = null; S.target = null; S.legal = []; S.handIds = null; S.fresh = new Set(); S.overShown = false; S.stall = 0; S.ended = null; S.overSheet = null;
		S.shown = null; S.shownN = 0; S.actor = HUMAN;                      // the table is simply drawn as it now is, nothing is played back
		attach(m2);
		S.logSeen = m2.log.length; S.logPainted = 0; S.logTurn = -1;
		if (S.els && S.els.log) clear(S.els.log);
		S.lastTurnToast = m2.gsm.game_state.turn_number;                    // no "your turn" for a turn the player is in already
		keep(m2);
		if (S.undoNote) S.undoNote.remove();                               // several steps back in a row: one note, not a pile of them
		S.undoNote = App.toast(broke ? T("已回到出错之前") : T("已撤回：{0}", undoLabel(res.what)), 1900);
		if (S.mounted) drive();                                             // (not on screen: it is drawn when the table is opened)
	};
	requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(begin, 0); }); });
	setTimeout(begin, 250);
}
document.addEventListener("keydown", function (e) {
	// Ctrl+Z / ⌘Z on a keyboard, while the table is up and nothing else is open over it
	if (!S.mounted || !S.match || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
	const t = e.target;
	if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
	if (document.querySelector(".sheet-wrap:not(.out):not(.sheet-prompt):not(.sheet-over), .insp:not(.out)")) return;
	e.preventDefault();
	undo();
});

function endTurn() {
	const m = S.match;
	const a = S.legal.find((x) => x.kind === "end_turn");
	if (!a) return;
	const canAttack = S.legal.some((x) => x.kind === "attack" || x.kind === "granted_attack");
	if (canAttack && core.prefs().confirmEnd) {
		App.confirm(T("这回合还可以使用招式。不攻击，直接结束回合？"), T("结束回合"), false, T("结束回合")).then(function (ok) { if (ok && S.match === m) doAct(a); });
		return;
	}
	doAct(a);
}
function openMenu() {
	const m = S.match, lesson = isTutor(m);
	const s = App.sheet({ title: lesson ? T("新手教学") : T("对局"), sub: T("{0}  对  {1}", App.deckName(m.opts.playerDeck), App.deckName(m.opts.aiDeck)), body: h("div", { class: "menu" },
		(function () {
			const info = undoInfo();
			return h("button", { type: "button", class: "btn btn-plain", "data-act": "undo", disabled: info ? null : true, onclick: function () { s.close(); undo(); } }, icon("undo"),
				info ? T("撤回上一步（{0}）", undoLabel(info)) : (lesson && m.journal.length ? T("撤回上一步（教练带着走的这一段不能撤）") : T("撤回上一步（还没有可以撤的）")));
		})(),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); showLog(); } }, icon("log"), T("对战记录")),
		App.rules ? h("button", { type: "button", class: "btn btn-plain", "data-act": "rules", onclick: function () { s.close(); App.rules(); } }, icon("book"), T("规则速查")) : null,
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); App.go(""); } }, icon("home"), lesson ? T("暂时离开（教学进度会留着）") : T("暂时离开（可以回来接着打）")),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () {
			const p = core.prefs(); core.setPrefs({ images: !p.images }); App.dropImages(); s.close(); repaint(); App.toast(p.images ? T("已关掉卡图") : T("已打开卡图"));
		} }, icon("eye"), core.prefs().images ? T("关掉卡图（只看文字）") : T("打开卡图")),
		App.matPicker ? h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); App.matPicker({ deck: m.opts.playerDeck }); } }, icon("image"), T("换牌桌背景")) : null,
		App.lookPicker ? h("button", { type: "button", class: "btn btn-plain", "data-act": "look", onclick: function () { s.close(); App.lookPicker(); } }, icon("drop"), T("换配色")) : null,
		lesson ? h("button", { type: "button", class: "btn btn-danger", "data-act": "quit-lesson", onclick: function () { s.close(); App.tutor.quit(); } }, icon("flag"), T("退出教学"))
			: h("button", { type: "button", class: "btn btn-danger", onclick: function () {
				s.close();
				App.confirm(T("认输并结束这一局？会记为一场失败。"), T("认输"), true).then(function (ok) { if (!ok || S.match !== m) return; m.conceded = true; m.concede(); drive(); });
			} }, icon("flag"), T("认输"))) });
}

// ------------------------------------------------------------------ looking at things
function showPile(title, cards) {
	const grid = h("div", { class: "card-grid" });
	if (!cards.length) grid.appendChild(h("p", { class: "muted", text: T("这里还没有卡。") }));
	for (const cv of cards.slice().reverse()) grid.appendChild(h("button", { type: "button", class: "tile", onclick: function () { App.showCard(cv); } }, App.cardEl(cv, { size: "m", key: "pile" }), h("span", { class: "tile-name", text: cv.name })));
	App.sheet({ title: title, sub: T("{0} 张 · 最新的在前", cards.length), className: "sheet-tall", body: grid });
}
function showLog() {
	const m = S.match;
	const box = h("div", { class: "log log-sheet" });
	for (const r of m.log) logLine(box, r);
	const s = App.sheet({ title: T("对战记录"), className: "sheet-tall", body: box });
	setTimeout(function () { s.body.scrollTop = s.body.scrollHeight; }, 30);
}
function showStadium(stad) {
	const a = S.legal.find((x) => x.kind === "use_stadium_effect");
	const extra = a ? h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-primary", "data-act": "stadium", onclick: function () { sheet.close(); doAct(a); } }, T("使用竞技场的效果"))) : null;
	const sheet = App.showCard(stad, extra);
}
function chipsOf(title, views) {
	if (!views.length) return null;
	const box = h("div", { class: "attached" }, h("span", { class: "attached-label", text: title }));
	for (const v of views) box.appendChild(h("button", { type: "button", class: "chip " + App.typeClass(core.card(v.uid)), onclick: function () { App.showCard(v); } }, v.name));
	return box;
}
// what is on a Pokémon in play: its HP, the damage, special conditions, and the cards attached to it or under it
function slotState(sv) {
	const state = h("div", { class: "slot-state" });
	state.appendChild(h("div", { class: "slot-state-hp" }, h("b", { text: "HP " + sv.hp + " / " + sv.maxHp }), sv.damage ? h("span", { text: T("已受伤害 {0}", sv.damage) }) : null,
		sv.status.map((st) => h("i", { class: "mk mk-st mk-" + st, text: App.STATUS_FULL[st] || st }))));
	const en = chipsOf(T("能量"), sv.energies); if (en) state.appendChild(en);
	const tl = chipsOf(T("道具"), sv.tools); if (tl) state.appendChild(tl);
	if (sv.stack.length > 1) state.appendChild(chipsOf(T("进化前"), sv.stack.slice(0, -1)));
	return state;
}
function showSlot(sv, focusAttacks) {
	const m = S.match;
	const mine = sv.owner === HUMAN;
	const myTurn = S.pend && S.pend.type === "main";
	const state = slotState(sv);
	const acts = h("div", { class: "slot-acts" });
	let sheet = null;
	const run = function (a) { sheet.close(); doAct(a); };
	if (mine) {
		for (const ab of m.abilityInfo(sv.ref)) {
			const a = S.legal.find((x) => x.kind === "use_ability" && x.slotKey === sv.key && x.abilityIndex === ab.index);
			acts.appendChild(h("div", { class: "act" + (a ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, h("span", { class: "tag tag-ab", text: T("特性") }), h("b", { text: ab.name }), ab.source ? h("small", { text: T("来自 {0}", ab.source) }) : null), ab.source && ab.text ? h("p", { class: "act-text", text: ab.text }) : null, !a && myTurn && ab.reason ? h("p", { class: "act-why", text: zh(ab.reason) }) : null),
				a ? h("button", { type: "button", class: "btn btn-primary btn-sm", "data-act": "ability:" + ab.index, onclick: function () { run(a); } }, T("使用")) : null));
		}
		if (sv.isActive) {
			for (const at of m.attackInfo()) {
				const a = S.legal.find((x) => at.granted ? (x.kind === "granted_attack" && x.name === at.name) : (x.kind === "attack" && x.attackIndex === at.index));
				const dmg = at.preview != null && at.preview > 0 && String(at.preview) !== String(at.damage).replace(/[^0-9]/g, "") ? T("{0} → 现在约 {1}", at.damage, at.preview) : at.damage;
				acts.appendChild(h("div", { class: "act act-atk" + (a ? "" : " off") },
					h("div", { class: "act-main" },
						h("div", { class: "act-head" }, App.cost(at.cost), h("b", { text: at.name }), h("span", { class: "act-dmg", text: dmg || "" })),
						at.granted && at.text ? h("p", { class: "act-text", text: at.text }) : null,
						!a && myTurn && at.reason ? h("p", { class: "act-why", text: zh(at.reason) }) : null),
					a ? h("button", { type: "button", class: "btn btn-attack btn-sm", "data-act": at.granted ? "granted" : "attack:" + at.index, onclick: function () { run(a); } }, T("使用招式")) : null));
			}
			const r = S.legal.find((x) => x.kind === "retreat");
			const why = myTurn && !r ? m.retreatWhyNot() : "";
			acts.appendChild(h("div", { class: "act" + (r ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, h("b", { text: T("撤退¦动作") }), sv.retreat ? App.cost("C".repeat(Math.min(sv.retreat, 6)), "sm") : h("small", { text: T("不需要能量") })), why ? h("p", { class: "act-why", text: zh(why) }) : null),
				r ? h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "retreat", onclick: function () { run(r); } }, T("撤退¦动作")) : null));
		}
	}
	sheet = App.showCard(sv.top, [state, acts.firstChild ? acts : null]);
	if (focusAttacks) setTimeout(function () { const el = sheet.body.querySelector(".act-atk"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" }); }, 60);
}

// ------------------------------------------------------------------ prompts
function answer(p, ans) {
	const m = S.match;
	if (!m || S.undoing) return false;
	S.actor = HUMAN;
	const ok = m.answer(p, ans);
	if (!ok) {
		if (m.error) { drive(); return false; }
		App.toast(T("这样选不行，再看一下要求"), 2200, "bad");
		return false;
	}
	closePrompt();
	const f = m.takeFailure();
	if (f) App.toast(T("这次没有生效{0}", f.reason ? T("：{0}", zh(f.reason)) : ""), 3000, "bad");
	keep(m);
	drive();
	return true;
}
function where(sv) { return sv.owner === HUMAN ? (sv.isActive ? T("我方战斗场") : T("我方备战区")) : (sv.isActive ? T("对手战斗场") : T("对手备战区")); }
function slotTile(sv, label) {
	const letters = energyLetters(sv);
	const en = h("span", { class: "slot-en" });
	letters.slice(0, 8).forEach(function (l) { en.appendChild(l === "*" ? h("span", { class: "en en-sp sm", text: T("特") }) : App.energy(l, "sm")); });
	return [App.cardEl(sv.top, { size: "s", key: "prompt" }), h("span", { class: "pick-info" }, h("b", { text: sv.top.name }), h("small", { text: where(sv) + " · HP " + sv.hp + "/" + sv.maxHp }), letters.length ? en : null, label && label.indexOf(sv.top.name) < 0 ? h("small", { class: "pick-label", text: App.zhPrompt(label) }) : null)];
}
function entryTile(e) {
	if (e.t === "card") return [App.cardEl(e.card, { size: "m", key: "prompt" }), h("span", { class: "pick-cap" }, h("span", { text: e.label && e.label.indexOf(e.card.name) < 0 ? App.zhPrompt(e.label) : e.card.name }))];
	if (e.t === "slot") return slotTile(e.slot, e.label);
	const kids = [];
	if (e.card) kids.push(App.cardEl(e.card, { size: "s", key: "prompt" }));
	kids.push(h("span", { class: "pick-text", text: App.zhPrompt(e.label || e.text) || T("（选项）") }));
	return kids;
}
function tileClass(e) { return "pick pick-" + e.t + (e.t === "text" && e.card ? " pick-withcard" : ""); }

// ------------------------------------------------------------------ prompts: reading a card before choosing it
// A choice is of no use to somebody who does not know the cards. Every tile of a choice that stands for a card, or
// for a Pokémon in play, therefore has a small button beside it - the "i" mark - that opens the card: its picture,
// its text and, for a Pokémon in play, what is on it. That sheet leafs through the other cards of the same choice
// and can choose the one it shows, so that nobody has to find the tile again. On a wide screen the choice has a
// pane as well, which shows the text of the card the pointer (or the keyboard, or a finger) is on.
// While the coach of the lesson leads, only what the coach lights up can be tapped: the tiles then have no such
// button (the pane works, there is nothing to tap in it).
//   S.pv: what the tiles of the choice on screen share - { pane, paneKey, any: a tile has a card to read, late: one will
//   have when the rest of the zone is opened, led: the coach leads }
function tileInfo(e) {
	if (e.t === "slot") return { view: e.slot.top, slot: e.slot, key: "s:" + e.slot.key };
	return e.card && e.card.uid ? { view: e.card, slot: null, key: "c:" + e.card.uid } : null;
}
function paneShow(d) {
	const pv = S.pv;
	if (!pv || pv.paneKey === d.key || pv.pane.offsetParent === null) return;          // (a narrow screen has no pane)
	pv.paneKey = d.key;
	clear(pv.pane);
	pv.pane.appendChild(App.cardText(d.view.uid));
	if (d.slot) pv.pane.appendChild(slotState(d.slot));
	pv.pane.scrollTop = 0;
}
// A long press that opened a card's sheet may end with a click of its own when the finger is lifted. That click
// belongs to the press, not to what lies under the finger by then (the sheet, or the dark beside it, which would
// close it again): a click that comes with no new touch and no key before it is dropped.
let pressTail = false;
document.addEventListener("pointerdown", function () { pressTail = false; }, true);
document.addEventListener("keydown", function () { pressTail = false; }, true);
document.addEventListener("click", function (ev) { if (!pressTail) return; pressTail = false; ev.stopPropagation(); ev.preventDefault(); }, true);
// A tile in its cell of the grid, with the "i" mark where there is a card to read.
//   verb: function -> what choosing the tile from the card's own sheet is called right now ({ text, kind }), or null
//   when it cannot be chosen there; without it the sheet only shows the card
function cellOf(tile, e, verb) {
	const cell = h("div", { class: "pick-cell" }, tile);
	const d = tileInfo(e), pv = S.pv;
	if (!d || !pv) return cell;
	pv.any = true;
	const look = function () { paneShow(d); };
	tile.addEventListener("mouseenter", look); tile.addEventListener("focus", look); tile.addEventListener("click", look);
	if (pv.led) return cell;
	const c = core.card(d.view.uid);
	const more = h("button", { type: "button", class: "pick-more", "aria-label": T("详情：{0}", c ? c.name : core.zhText(String(d.view.name))), title: T("详情") }, icon("info"));
	const m = { d: d, tile: tile, verb: verb || null };
	more._more = m; tile._more = m;
	more.addEventListener("click", function () { openMore(m); });
	// (the right mouse button, and a long press where the browser makes a "context menu" of it, do the same)
	tile.addEventListener("contextmenu", function (ev) { ev.preventDefault(); pressTail = true; openMore(m); });
	cell.classList.add("has-more");
	cell.appendChild(more);
	return cell;
}
// what a tile that cannot be chosen does when it is tapped: it shows its card
function lookAt(tile, e) { if (tile._more) openMore(tile._more); else if (e.t === "card") App.showCard(e.card); }
function pickVerb(e, on) { return on ? { text: T("取消选择¦这一张"), kind: "plain" } : { text: e.t === "slot" ? T("选这只宝可梦") : T("选这张"), kind: "primary" }; }
// The sheet of one card of the choice. It begins at the tile whose mark was tapped.
function openMore(first) {
	const ps = S.promptSheet;
	if (!ps || ps.closed || S.undoing || (S.moreSheet && !S.moreSheet.closed)) return;
	if (!core.prefs().moreSeen) core.setPrefs({ moreSeen: true });                    // the hint about the mark has done its job
	// the cards of this choice that are on screen, each of them once, in the order they lie in the panel
	const groups = function () {
		const by = new Map(), out = [];
		for (const b of Array.from(ps.body.querySelectorAll(".pick-more"))) {
			const m = b._more;
			if (!m || b.offsetParent === null || b.closest("details:not([open])")) continue;      // (not the rest of a zone while it is folded away)
			let g = by.get(m.d.key);
			if (!g) { g = { key: m.d.key, items: [] }; by.set(m.d.key, g); out.push(g); }
			g.items.push(m);
		}
		return out;
	};
	const verbOf = function (m) { return m.verb && m.tile.isConnected !== false && !m.tile.disabled ? m.verb() : null; };
	let sheet = null, at = first;
	const show = function (m) {
		at = m;
		const gs = groups(), i = gs.findIndex(function (g) { return g.key === m.d.key; });
		const det = App.cardDetail(m.d.view, m.d.slot ? slotState(m.d.slot) : null);
		sheet.setTitle(det.title, [m.d.slot ? where(m.d.slot) : "", gs.length > 1 && i >= 0 ? (i + 1) + " / " + gs.length : ""].filter(Boolean).join(" · "));
		clear(sheet.body);
		sheet.body.appendChild(det.body);
		sheet.body.scrollTop = 0;
		const v = verbOf(m), btns = [];
		if (gs.length > 1) {
			btns.push({ icon: "back", aria: T("上一张"), kind: "plain", cls: "btn-nav", act: "prev", disabled: i <= 0, onClick: function () { go(-1); } });
			btns.push({ icon: "back", iconCls: "flip", aria: T("下一张"), kind: "plain", cls: "btn-nav", act: "next", disabled: i < 0 || i >= gs.length - 1, onClick: function () { go(1); } });
		}
		btns.push(v ? { label: v.text, kind: v.kind, grow: true, act: "choose", onClick: function () {
			const tile = m.tile;
			sheet.close("choose");
			tile.click();
			if (tile.isConnected !== false && tile.scrollIntoView) tile.scrollIntoView({ block: "nearest" });
		} } : { label: T("回到选择"), kind: "plain", grow: true, act: "back", onClick: function () { sheet.close("back"); } });
		sheet.setButtons(btns);
	};
	// to the card before or after this one; of several tiles with the same card, one that can be chosen
	const go = function (dl) {
		const gs = groups(), i = gs.findIndex(function (g) { return g.key === at.d.key; });
		const g = gs[i < 0 ? 0 : i + dl];
		if (g) show(g.items.find(verbOf) || g.items[0]);
	};
	const onKey = function (ev) {
		if (!sheet || sheet.closed || (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight")) return;
		const open = document.querySelectorAll("#layer .sheet-wrap:not(.out)");
		if (open[open.length - 1] !== sheet.el) return;                               // (something else lies on top of it)
		ev.preventDefault();
		go(ev.key === "ArrowLeft" ? -1 : 1);
	};
	sheet = App.sheet({ title: "", className: "sheet-detail sheet-more", body: null, onClose: function () { document.removeEventListener("keydown", onKey); if (S.moreSheet === sheet) S.moreSheet = null; } });
	S.moreSheet = sheet;
	document.addEventListener("keydown", onKey);
	show(first);
}

function showPrompt(p) {
	if (S.promptSheet && !S.promptSheet.closed) return;
	S.prompt = p;
	const pv = S.pv = { pane: h("aside", { class: "pick-pane" }, h("p", { class: "muted small", text: T("把鼠标移到卡上，或点一张卡，这里会显示它的文字。") })), paneKey: "", any: false, late: false,
		led: isTutor() && App.tutor.status().guided };
	const ui = PROMPTS[p.kind] ? PROMPTS[p.kind](p) : stepPrompt(p);
	let body = ui.body;
	const split = pv.any || pv.late;
	if (split) {
		// until the mark has been used once, a line says what it is for
		const hint = pv.any && !pv.led && !core.prefs().moreSeen ? h("p", { class: "pick-hint" }, icon("info"), h("span", { text: T("不认识的卡，点它的「i」标记看详情。") })) : null;
		body = h("div", { class: "pick-split" }, h("div", { class: "pick-main" }, hint, body), pv.pane);
	}
	const sheet = App.sheet({ title: zh(App.zhPrompt(ui.title || p.title)), sub: ui.sub || "", body: body, closable: false, modal: true, peek: true,
		className: "sheet-prompt" + (ui.tall ? " sheet-tall" : "") + (split ? " sheet-split" : ""), buttons: [] });
	S.promptSheet = sheet;
	if (undoInfo()) {
		// a choice the player would rather not make: back to before the step that asked for it
		const head = sheet.sheet.querySelector(".sheet-head");
		head.insertBefore(undoButton("btn btn-ghost btn-sm btn-undo", T("撤回")), head.children[1] || null);
	}
	const refresh = function () { sheet.setButtons(ui.buttons()); tick(); };
	ui.onChange = refresh;
	refresh();
}
// a grid the player picks from; returns { el, picked: Set(index), paint }
function picker(entries, o) {
	const picked = new Set();
	const el = h("div", { class: "pick-grid" + (o.list ? " pick-list" : "") });
	const tiles = [];
	entries.forEach(function (e, i) {
		const idx = e.index === undefined ? i : e.index;
		const disabled = idx < 0 || o.locked;
		const b = h("button", { type: "button", class: tileClass(e) + (idx < 0 ? " off" : ""), "data-pick": String(idx), disabled: disabled && !o.viewDisabled ? true : null }, entryTile(e));
		if (idx < 0 && !o.locked) b.appendChild(h("span", { class: "pick-badge", text: T("不可选") }));
		b.addEventListener("click", function () {
			if (disabled) { lookAt(b, e); return; }
			if (picked.has(idx)) picked.delete(idx);
			else {
				if (o.max === 1) picked.clear();
				else if (picked.size >= o.max) { App.toast(T("最多选 {0} 个", o.max), 1500); return; }
				picked.add(idx);
			}
			paintTiles();
			if (o.onChange) o.onChange();
			if (o.instant && picked.size === 1) o.instant(idx);
		});
		tiles.push([b, idx]);
		// (an option in words that comes with a card is not that card: its sheet only shows it)
		el.appendChild(cellOf(b, e, disabled || e.t === "text" ? null : function () { return pickVerb(e, picked.has(idx)); }));
	});
	function paintTiles() { for (const t of tiles) t[0].classList.toggle("on", picked.has(t[1])); }
	return { el: el, picked: picked, paint: paintTiles };
}
function countLabel(n, min, max) { return min === max ? T("已选 {0} / {1}", n, max) : T("已选 {0}（{1} 到 {2} 个）", n, min, max); }

const PROMPTS = {
	starting_player_choice: function (p) {
		return { title: T("硬币是你赢了"), body: h("p", { class: "confirm-text", text: T("选择先攻还是后攻。先攻的第一个回合不能使用招式和支援者。") }), buttons: function () {
			return [{ label: T("我后攻"), kind: "plain", grow: true, onClick: function () { answer(p, false); } }, { label: T("我先攻"), kind: "primary", grow: true, onClick: function () { answer(p, true); } }];
		} };
	},
	mulligan_extra_draw: function (p) {
		return { title: T("对手重抽了手牌"), body: h("p", { class: "confirm-text", text: T("对手起手没有基础宝可梦，重抽了 {0} 次。你可以多抽 {1} 张牌。", p.count, p.count) }), buttons: function () {
			return [{ label: T("不抽"), kind: "plain", onClick: function () { answer(p, false); } }, { label: T("多抽 {0} 张", p.count), kind: "primary", grow: true, onClick: function () { answer(p, true); } }];
		} };
	},
	setup_active: function (p) {
		const ui = { title: T("选 1 只基础宝可梦放到战斗场"), sub: T("开局准备") };
		const pk = picker(p.cards.map((c) => ({ t: "card", card: c, label: "" })), { max: 1, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: T("放到战斗场"), kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.cards[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	setup_bench: function (p) {
		const ui = { title: T("要不要再放基础宝可梦到备战区"), sub: T("最多 5 只，也可以不放") };
		const pk = picker(p.cards.map((c) => ({ t: "card", card: c, label: "" })), { max: Math.min(5, p.cards.length), onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: pk.picked.size ? T("放这 {0} 只，开始对战", pk.picked.size) : T("不放，开始对战"), kind: "primary", grow: true, onClick: function () { answer(p, Array.from(pk.picked).sort((a, b) => a - b).map((i) => p.cards[i])); } }]; };
		return ui;
	},
	take_prize: function (p) {
		const box = h("div", { class: "prize-pick" });
		p.slots.forEach(function (on, i) {
			box.appendChild(on ? h("button", { type: "button", class: "prize-btn", "aria-label": T("第 {0} 张奖赏卡", i + 1), onclick: function () { answer(p, i); } }, App.cardBack("m")) : h("span", { class: "prize-btn gone" }));
		});
		return { title: T("拿 1 张奖赏卡"), sub: T("点一张背面朝上的卡"), body: box, buttons: function () { return []; } };
	},
	send_out: function (p) {
		const ui = { title: T("选 1 只备战宝可梦上场"), sub: T("战斗宝可梦昏厥了") };
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: T("派上场"), kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.slots[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	retreat_energy: function (p) {
		const ui = { title: T("选撤退要弃掉的能量"), sub: T("撤退需要 {0} 个能量", p.cost) };
		const pk = picker(p.energies.map((c) => ({ t: "card", card: c, label: "" })), { max: p.energies.length, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () {
			const chosen = Array.from(pk.picked).sort((a, b) => a - b).map((i) => p.energies[i]);
			return [{ label: T("不撤退了"), kind: "plain", onClick: function () { answer(p, null); } }, { label: T("弃掉这些，继续"), kind: "primary", grow: true, disabled: !S.match.retreatSelectionValid(p, chosen), onClick: function () { answer(p, chosen); } }];
		};
		return ui;
	},
	retreat_bench: function (p) {
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, instant: function (i) { answer(p, p.slots[i]); } });
		return { title: T("换谁上场"), sub: T("点一只备战宝可梦"), body: pk.el, buttons: function () { return [{ label: T("不撤退了"), kind: "plain", grow: true, onClick: function () { answer(p, null); } }]; } };
	},
	heavy_baton_target: function (p) {
		const ui = { title: p.title, sub: T("把最多 {0} 个能量转给 1 只备战宝可梦", p.count) };
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: T("转给它"), kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.slots[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	exp_share_target: function (p) {
		const ui = { title: p.title || T("学习装置"), sub: T("可以把 1 个基本能量转给这只宝可梦") };
		const en = picker(p.energies.map((c) => ({ t: "card", card: c, label: "" })), { max: 1, onChange: function () { ui.onChange(); } });
		const sl = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		if (p.slots.length === 1) { sl.picked.add(0); sl.paint(); }
		ui.body = [h("h3", { class: "sec-title", text: T("选 1 个能量") }), en.el, h("h3", { class: "sec-title", text: T("转给") }), sl.el];
		ui.buttons = function () {
			return [{ label: T("不转移"), kind: "plain", onClick: function () { answer(p, null); } },
				{ label: T("转移"), kind: "primary", grow: true, disabled: en.picked.size !== 1 || sl.picked.size !== 1, onClick: function () { answer(p, { slot: p.slots[Array.from(sl.picked)[0]], energy: p.energies[Array.from(en.picked)[0]] }); } }];
		};
		return ui;
	},
};

// prompts that card effects ask for: pick cards / Pokémon, hand things out, place damage counters
function stepPrompt(p) {
	const ui = { title: p.title, tall: true };
	const who = p.actor === AI ? T("对手的效果") : "";
	const src = p.source ? core.zhText(String(p.source.name)) : "";                    // (it goes into a line with other words: the name is put into the language here)
	ui.sub = [who, src].filter(Boolean).join(" · ");
	const head = [];
	if (p.source) head.push(h("button", { type: "button", class: "chip " + App.typeClass(core.card(p.source.uid)), onclick: function () { App.showCard(p.source); } }, T("查看「{0}」", p.source.name)));
	if (p.subject && (!p.source || p.subject.id !== p.source.id)) head.push(h("button", { type: "button", class: "chip", onclick: function () { App.showCard(p.subject); } }, T("查看「{0}」", p.subject.name)));
	const headEl = head.length ? h("div", { class: "prompt-head" }, head) : null;
	const cancelBtn = function () { return p.cancel ? [{ label: p.cancelEmpty ? T("不用") : T("取消"), kind: "plain", onClick: function () { answer(p, null); } }] : []; };

	if (p.mode === "pick" || p.mode === "slots") {
		const interactive = !p.readonly && p.clickable;
		const shown = interactive ? p.display.filter((e) => e.index >= 0) : p.display;
		const rest = interactive ? p.display.filter((e) => e.index < 0) : [];
		if (rest.some(tileInfo)) S.pv.late = true;                                     // (cards to read that come on screen only when the rest is opened)
		const textOnly = shown.every((e) => e.t === "text");
		const single = p.min === 1 && p.max === 1;
		const pk = picker(shown, { max: Math.max(1, p.max), list: (textOnly && shown.length > 0) || p.mode === "slots", locked: !interactive, viewDisabled: true, onChange: function () { ui.onChange(); },
			instant: single && textOnly && !p.utility.length ? function (i) { answer(p, [i]); } : null });
		let body = pk.el;
		if (p.groups && p.groups.length) {
			// cards attached to Pokémon: show which Pokémon each belongs to
			body = h("div", null);
			const used = new Set();
			const tiles = Array.from(pk.el.children);
			for (const g of p.groups) {
				const box = h("div", { class: "pick-grid" });
				for (const i of g.indices) { const pos = shown.findIndex((e) => e.index === i); if (pos >= 0 && !used.has(pos)) { used.add(pos); box.appendChild(tiles[pos]); } }
				if (box.firstChild) { body.appendChild(h("h3", { class: "sec-title", text: g.slot ? T("{0} · {1}", where(g.slot), g.slot.top.name) : T("场上") })); body.appendChild(box); }
			}
			const others = h("div", { class: "pick-grid" });
			tiles.forEach(function (t, pos) { if (!used.has(pos)) others.appendChild(t); });
			if (others.firstChild) body.appendChild(others);
		}
		const parts = [headEl];
		if (interactive && !shown.length) parts.push(h("p", { class: "muted", text: T("这次没有可以选的卡。") }));
		parts.push(body);
		if (rest.length) {
			// the rest of the zone you are looking through (e.g. the whole deck during a search); built only when opened
			const det = h("details", { class: "rest" }, h("summary", { text: T("看其余的 {0} 张（这次不能选）", rest.length) }));
			det.addEventListener("toggle", function () {
				if (!det.open || det.dataset.built) return;
				det.dataset.built = "1";
				const grid = h("div", { class: "pick-grid" });
				for (const e of rest) {
					const b = h("button", { type: "button", class: tileClass(e) + " off" }, entryTile(e));
					b.addEventListener("click", function () { lookAt(b, e); });
					grid.appendChild(cellOf(b, e, null));
				}
				det.appendChild(grid);
			});
			parts.push(det);
		}
		const need = p.readonly ? "" : (p.max <= 0 ? "" : (p.min === p.max ? T("选 {0} 个", p.max) : (p.min === 0 ? T("最多选 {0} 个，也可以不选", p.max) : T("选 {0} 到 {1} 个", p.min, p.max))));
		if (need) ui.sub = [ui.sub, need].filter(Boolean).join(" · ");
		if (p.hidden) ui.sub = [ui.sub, T("看不到卡面")].filter(Boolean).join(" · ");
		ui.body = parts;
		ui.buttons = function () {
			const out = cancelBtn();
			for (const u of p.utility) out.push({ label: App.zhPrompt(u.label), kind: p.readonly || !p.clickable ? "primary" : "plain", grow: p.readonly || !p.clickable, onClick: function () { answer(p, u.indices); } });
			if (interactive && !(single && textOnly && shown.length && !p.utility.length)) {
				const n = pk.picked.size;
				out.push({ label: n === 0 && p.min === 0 ? T("不选，继续") : T("确定（{0}）", countLabel(n, p.min, p.max)), kind: "primary", grow: true, disabled: n < p.min || n > p.max, onClick: function () { answer(p, Array.from(pk.picked).sort((a, b) => a - b)); } });
			} else if (p.readonly && !p.utility.length) out.push({ label: T("继续"), kind: "primary", grow: true, onClick: function () { answer(p, []); } });
			return out;
		};
		return ui;
	}

	if (p.mode === "assign") {
		const assigns = [];                       // { source, target }
		let cur = -1;
		const srcBox = h("div", { class: "pick-grid" }), tgtBox = h("div", { class: "pick-grid pick-list" }), sumBox = h("div", { class: "assign-sum" });
		const limit = p.max > 0 ? p.max : p.sources.length;
		const perTarget = function (t) { return assigns.filter((a) => a.target === t).length; };
		const targetOk = function (t) {
			if (cur < 0) return false;
			if ((p.exclude[String(cur)] || []).indexOf(t) >= 0) return false;
			if (p.maxPerTarget > 0 && perTarget(t) >= p.maxPerTarget) return false;
			if (p.singleTarget && assigns.length && assigns[0].target !== t) return false;
			return true;
		};
		const nameOf = function (e) { return e.t === "card" ? e.card.name : (e.t === "slot" ? e.slot.top.name : (e.label || e.text)); };
		function paintAssign() {
			clear(srcBox); clear(tgtBox); clear(sumBox);
			p.display.forEach(function (e) {
				const idx = e.index;
				const a = assigns.find((x) => x.source === idx);
				const b = h("button", { type: "button", class: tileClass(e) + (idx < 0 ? " off" : "") + (idx >= 0 && cur === idx ? " on" : "") + (a ? " done" : "") }, entryTile(e));
				if (idx < 0) b.appendChild(h("span", { class: "pick-badge", text: T("不可选") }));
				if (a) b.appendChild(h("span", { class: "pick-badge to", text: T("→ {0}", nameOf(p.targets[a.target])) }));
				b.addEventListener("click", function () {
					if (idx < 0) { lookAt(b, e); return; }
					if (a) { assigns.splice(assigns.indexOf(a), 1); cur = -1; }
					else if (cur === idx) cur = -1;
					else { if (assigns.length >= limit) { App.toast(T("最多分配 {0} 个", limit), 1500); return; } cur = idx; }
					paintAssign(); ui.onChange();
				});
				srcBox.appendChild(cellOf(b, e, idx < 0 ? null : function () { return a ? { text: T("收回这张"), kind: "plain" } : pickVerb(e, cur === idx); }));
			});
			p.targets.forEach(function (e, t) {
				const n = perTarget(t);
				const b = h("button", { type: "button", class: tileClass(e) + (cur >= 0 && targetOk(t) ? " can" : "") + (cur >= 0 && !targetOk(t) ? " off" : "") }, entryTile(e));
				if (n) b.appendChild(h("span", { class: "pick-badge to", text: T("已分配 {0}", n) }));
				b.addEventListener("click", function () {
					if (cur < 0) { App.toast(T("先点上面要分配的那一张"), 1600); return; }
					if (!targetOk(t)) { App.toast(T("不能分配给它"), 1500, "bad"); return; }
					assigns.push({ source: cur, target: t }); cur = -1;
					paintAssign(); ui.onChange();
				});
				tgtBox.appendChild(cellOf(b, e, function () { return cur >= 0 && targetOk(t) ? { text: T("分配给它"), kind: "primary" } : null; }));
			});
			sumBox.textContent = cur >= 0 ? T("再点下面的一个目标") : (assigns.length ? T("已分配 {0}{1}，点已分配的可以收回", assigns.length, p.max > 0 ? " / " + p.max : "") : T("先点一张要分配的，再点目标"));
		}
		paintAssign();
		const need = p.min === p.max && p.max > 0 ? T("要分配 {0} 个", p.max) : (p.min > 0 ? T("至少分配 {0} 个", p.min) : T("可以不分配")) + (p.max > 0 && p.min !== p.max ? T("，最多 {0} 个", p.max) : "");
		ui.sub = [ui.sub, need].filter(Boolean).join(" · ");
		ui.body = [headEl, sumBox, h("h3", { class: "sec-title", text: T("要分配的") }), srcBox, h("h3", { class: "sec-title", text: T("分配给") }), tgtBox];
		ui.buttons = function () {
			const out = cancelBtn();
			const n = assigns.length;
			out.push({ label: n === 0 && p.min === 0 ? T("不分配，继续") : T("确定（已分配 {0}）", n), kind: "primary", grow: true, disabled: n < p.min || (p.max > 0 && n > p.max), onClick: function () { answer(p, assigns.map((a) => ({ source: a.source, target: a.target }))); } });
			return out;
		};
		return ui;
	}

	// damage counters
	const counts = p.targets.map(() => 0);
	const sum = function () { return counts.reduce((s, n) => s + n, 0); };
	const used = function () { return counts.filter((n) => n > 0).length; };
	const list = h("div", { class: "pick-grid pick-list" }), sumBox = h("div", { class: "assign-sum" });
	function paintCounters() {
		clear(list);
		const left = p.total - sum();
		p.targets.forEach(function (e, t) {
			const canAdd = left > 0 && !(p.maxAssignments > 0 && counts[t] === 0 && used() >= p.maxAssignments);
			const row = h("div", { class: tileClass(e) + " pick-row" + (counts[t] ? " on" : "") }, entryTile(e),
				h("div", { class: "stepper" },
					h("button", { type: "button", class: "btn-icon", "aria-label": T("减少"), disabled: counts[t] > 0 ? null : true, onclick: function () { counts[t]--; paintCounters(); ui.onChange(); } }, icon("minus")),
					h("b", { text: String(counts[t]) }),
					h("button", { type: "button", class: "btn-icon", "aria-label": T("增加"), disabled: canAdd ? null : true, onclick: function () { counts[t]++; paintCounters(); ui.onChange(); } }, icon("plus")),
					h("button", { type: "button", class: "btn btn-ghost btn-sm", disabled: canAdd ? null : true, onclick: function () { counts[t] += left; paintCounters(); ui.onChange(); } }, T("全放这"))));
			list.appendChild(cellOf(row, e, null));
		});
		sumBox.textContent = T("还有 {0} 个伤害指示物要放（每个 10 点伤害）", left);
	}
	paintCounters();
	ui.sub = [ui.sub, T("共 {0} 个伤害指示物{1}", p.total, p.maxAssignments > 0 ? T("，最多放到 {0} 只身上", p.maxAssignments) : "")].filter(Boolean).join(" · ");
	ui.body = [headEl, sumBox, list];
	ui.buttons = function () {
		const out = cancelBtn();
		const n = sum();
		out.push({ label: T("确定（已放 {0} / {1}）", n, p.total), kind: "primary", grow: true, disabled: !(n === p.total || (p.allowPartial && n <= p.total)), onClick: function () { answer(p, counts.map((c, t) => ({ target: t, counters: c })).filter((x) => x.counters > 0)); } });
		return out;
	};
	return ui;
}
})();
