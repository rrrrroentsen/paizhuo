// 牌桌 · battle: the table, the player's moves, every kind of prompt, the opponent's pacing.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon, clear = App.clear;
let core = null;
const HUMAN = 0, AI = 1;
const S = { match: null, sel: null, target: null, prompt: null, promptSheet: null, aiTimer: 0, stall: 0, logSeen: 0, legal: [], els: null, handIds: null, fresh: new Set(), overShown: false, lastTurnToast: -1, spot: 0, mounted: false,
	fx: null, shown: null, shownN: 0, actor: HUMAN, undoing: false, ended: null, overSheet: null, undoNote: null, pv: null, moreSheet: null, ko: 0, review: null };

App.initBattle = function (c) { core = c; };
App.battleActive = function () { return !!S.match; };
// The beginner's tutorial (tutor.js) is a match like any other on this table, but it is kept apart from "the match in
// progress": it has its own saved state, is never written to the records, and leaves an unfinished game alone.
function isTutor(m) { m = m || S.match; return !!(m && m.opts && m.opts.tutorial && App.tutor); }
// (a recording that is being watched is not a match in progress: nothing of it is saved)
// (nor is a position that is played again: it starts afresh every time)
function keep(m) { if (S.review || (m && m.opts.puzzle)) return; if (isTutor(m)) App.tutor.save(m); else core.saveCurrent(m); }
function tick() { if (App.tutor) App.tutor.tick(); }
// (branch: it goes on from a step of a recording, with the decks of that recording - names: what they were called)
App.savedMatch = function () {
	if (S.match && !S.match.over && !isTutor() && !S.review && !S.match.opts.puzzle) return { playerDeck: Number(S.match.opts.playerDeck), aiDeck: Number(S.match.opts.aiDeck), live: true, branch: S.match.opts.branch || null, names: S.match.opts.branch ? S.match.deckNames : null, mode: core.cleanMode(S.match.opts.mode) };
	const c = core.loadCurrent();
	if (c && c.branch) c.names = [String(c.decks[0].deck_name || ""), String(c.decks[1].deck_name || "")];
	return c;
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
App.battlePeek = function () { return { thinks: S.thinks || 0, match: S.match, mounted: S.mounted, pend: S.pend, sel: S.sel, target: S.target, prompt: S.prompt, promptSheet: S.promptSheet, legal: S.legal, snap: S.snap, els: S.els, undoing: S.undoing, review: S.review, ko: S.ko }; };
// "undo the last step": do it, and what it would take back now ({ cut, kind, name, label } or null)
App.battleUndo = function () { undo(); };
App.battleUndoInfo = function () { const i = undoInfo(); return i ? Object.assign({ label: undoLabel(i) }, i) : null; };

function endMatch() {
	stopAI(); closePrompt();
	analysisStop();                                                        // (an analysis that is under way holds the engine)
	if (S.review) { if (S.review.timer) clearTimeout(S.review.timer); S.review = null; }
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
		// (2.1.0: both with the coin that is chosen, as it fell)
		// (several flips in a row - "flip three coins" - are one note that grows: a note at the table takes the place of
		//  the one before it)
		if (ev.type === "log" && ev.rec.kind === "coin" && S.mounted && !m.replaying && !(fxOn() && S.shown)) {
			const now = Date.now();
			if (!S.coinRun || now - S.coinRun.t > 1200) S.coinRun = { t: now, list: [] };
			S.coinRun.t = now; S.coinRun.list.push(!!ev.rec.coin);
			const run = S.coinRun.list.slice(-6);
			App.toast(T("投硬币：{0}", run.map(function (c) { return c ? T("正面") : T("反面"); }).join(" ")), 1500 + 250 * (run.length - 1), ev.rec.coin ? "good" : "plain", App.coin ? run.map(function (c) { return App.coin.face(c ? "head" : "tail", 0); }) : null);
		}
		if (ev.type === "log" && ev.rec.kind === "game_start" && !m.replaying && !S.review) tossNote(m);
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
	const mo = { playerDeck: Number(o.playerDeck), aiDeck: ai, first: o.first || "coin", seed: o.seed == null ? null : o.seed, level: core.levelOf(o.level == null ? core.prefs().level : o.level) };
	const mode = core.cleanMode(o.mode);                                   // (2.0.0: a match of the gym challenge or of a tournament)
	if (mode) mo.mode = mode;
	const m = new core.Match(mo);
	try { m.start(); } catch (e) { App.toast(T("开局失败：{0}", e && e.message ? e.message : e), 3500, "bad"); return; }
	attach(m);
	core.saveCurrent(m);
	App.go("battle");
};
// (2.1.0) The toss that decides who begins, shown with the coin that is chosen (coin.js). Won: the panel that asks
// which to take shows the coin (PROMPTS.starting_player_choice). Lost: said here, in a note with the coin as it
// fell, once the opponent has said who begins - until now a lost toss was only a line of the record. Nothing of
// the match is touched by either: the note is made from what the record already holds.
function tossNote(m) {
	const rec = m.log && m.log[0];
	if (!rec || rec.kind !== "coin" || rec.coin || m.opts.first !== "coin" || m.opts.puzzle || m.opts.tutorial) return;
	let first = -1;
	try { first = m.snapshot().first; } catch (e) { /* the note then says less */ }
	const pic = App.coin ? App.coin.face("tail", 0) : null;
	App.toast(first === HUMAN ? T("硬币是反面：对手选了后攻，你先攻") : (first === 1 - HUMAN ? T("硬币是反面：对手先攻") : T("硬币是反面")), 3000, "plain", pic);
}
App.resumeMatch = function () {
	if (S.match && !S.match.over && !isTutor() && !S.review && !S.match.opts.puzzle) { App.go("battle"); return; }
	const c = core.loadCurrent();
	if (!c) { App.toast(T("没有可以继续的对局")); App.render(); return; }
	const t = App.toast(T("正在恢复对局…"), 20000);
	setTimeout(function () {
		try {
			endMatch();
			const o = { playerDeck: c.playerDeck, aiDeck: c.aiDeck, first: c.first, seed: c.seed, level: c.level, legacy: !!c.legacy, looks: c.looks };
			if (c.branch) { o.decks = c.decks; o.branch = c.branch; }            // (it goes on from a step of a recording)
			if (c.mode) o.mode = c.mode;                                          // (a match of the gym challenge or of a tournament)
			const m = new core.Match(o);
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
	els.rv = h("div", { class: "b-rv", hidden: true });                    // (a recording that is watched: where it stands, what comes next)
	els.handwrap = h("div", { class: "b-handwrap" }, els.selbar, els.hand);
	board.appendChild(els.rv);                                              // (a part of the table of its own: the stylesheet says where it stands in each layout)
	board.appendChild(els.handwrap);
	board.appendChild(els.spot);
	board.appendChild(els.fx);
	els.board = board;
	main.appendChild(board);
	S.fx = window.PTCGFx ? window.PTCGFx.create({ board: board, layer: els.fx, me: HUMAN, speed: fxSpeed, cardEl: fxCard, backEl: function () { return App.cardBack("s", "fx-back"); }, chipEl: fxChip,
		coin: function (heads) { return App.coin ? App.coin.face(heads ? "head" : "tail", 0) : null; },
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
	els.inspect = h("div", { class: "inspect" }, h("p", { class: "muted", text: T("点一张卡（或把鼠标移到卡上），这里会显示它的卡图和文字。") }));
	main.appendChild(h("aside", { class: "b-side b-side-r" }, h("h2", { text: T("卡牌") }), els.inspect));
	main.appendChild(h("div", { class: "rotate-note" }, h("b", { text: T("请把手机竖过来") }), h("span", { text: T("横着拿屏幕太矮，摆不下牌桌。") })));
	els.main = main;
	S.els = els; S.mounted = true; S.prompt = null; S.promptSheet = null; S.logPainted = 0; S.handIds = null;
	S.logSeen = Math.min(S.logSeen, m.log.length);
	setTimeout(function () { layout(); drive(); }, 0);
	return main;
};
// Card sizes on the table are computed here and handed to the stylesheet as pixel values, so the table fits any
// screen exactly and does not depend on how a browser resolves percentage heights.
const RATIO = 63 / 88;
// The table is laid out in one of two ways, by the room there is (2.1.0):
//   "stack"  a screen higher than wide: the five rows one under another - the opponent's Bench, its Active Pokémon,
//            the strip between the sides, the player's Active Pokémon, the player's Bench - then the bar and the hand;
//   "rows"   a screen wider than high (a tablet or a phone held sideways, a desktop window): each side is one row,
//            its Bench beside its Active Pokémon, so that the cards stay large although the screen is low; the bar
//            stands beside the hand, under the Active Pokémon.
function modeOf(W, H) { return W >= H * 1.2 ? "rows" : "stack"; }
// What stands beside the table on a large window (W, H: the whole screen of the match): the card that is looked
// at, from 1180 by 600; the record of the match as well, from 1500 by 700. But not at the table's cost: where the
// window is wide enough for each side to lie in one row, a panel that would take that away is left out - the
// record first (it is also reached from the bar and from the line in the middle of the table).
function sidesOf(W, H) {
	let right = W >= 1180 && H >= 600, left = W >= 1500 && H >= 700;
	if (W >= H * 1.2) {
		if (left && W - 320 - 280 < H * 1.2) left = false;
		if (right && W - 320 < H * 1.2) right = false;
	}
	return { left: left ? 280 : 0, right: right ? 320 : 0 };
}
// the heights the stylesheet gives the bars and the room around the rows, for each way (app.css says the same)
function metrics(W, H, mode) {
	if (mode === "rows") { const low = H < 520; return { top: low ? 40 : 48, mid: low ? 28 : 32, bar: 0, pv: low ? 4 : 8, handPad: low ? 16 : 26, gap: W >= 1000 ? 10 : 6, dock: low ? 240 : 300 }; }
	return { top: 48, mid: T.lang !== "zh" && W < 600 ? 56 : 32, bar: 54, pv: 0, handPad: 26, gap: W >= 1000 ? 10 : 6, dock: 0 };
}
// W, H: the board; fixed: the height of its bars together; safeB: what the bottom edge of the screen keeps free;
// dockH (a wide table): the height that what stands beside the hand needs - the buttons and, while a recording is
// watched or a position is played, the lines that say where it stands
function sizes(W, H, fixed, safeB, dockH) {
	const mode = modeOf(W, H), k = metrics(W, H, mode), gap = k.gap;
	if (mode === "rows") {
		// two rows of Pokémon and the hand share the height; the Active Pokémon sets the height of a row
		const avail = Math.max(150, H - fixed - safeB - 4 * k.pv - k.handPad);
		let ha = Math.min(avail / 2.78, 330);
		// (the last row is as high as the hand - or as what stands beside it: the rows of Pokémon give way if they must)
		const need = Math.max(0, (dockH || 0) - k.handPad - safeB);
		if (avail - 2 * ha < need) ha = Math.max(56, (avail - need) / 2);
		const hh = Math.max(40, Math.min(avail - 2 * ha, ha * 0.86, 240));
		// the second column: the Active Pokémon and, beside it, the Stadium (a card of the Bench's size) - and the
		// bar under it needs its room too; the Bench gets the rest: five Pokémon side by side
		let hb = ha * 0.88, col2 = 0;
		for (let i = 0; i < 3; i++) {
			col2 = Math.max(k.dock, ha * RATIO + gap + hb * RATIO + 20);
			const maxBenchW = (W - col2 - 16 - 4 * gap) / 5;
			if (hb * RATIO > maxBenchW) hb = maxBenchW / RATIO;
		}
		hb = Math.max(40, hb);
		return { mode: mode, ha: ha, hb: hb, hh: hh, col2: Math.round(col2), k: k };
	}
	const pads = 10 + 12 + 12 + 10 + k.handPad;                // vertical padding of the five card rows (the hand's: room for its cards to lean and to be lifted)
	const avail = Math.max(200, H - fixed - safeB - pads);
	const unit = avail / (1 + 1.65 + 1.65 + 1 + 1.45);
	let hb = unit, ha = unit * 1.65, hh = unit * 1.45;
	const maxBenchW = (W - 16 - 4 * gap) / 5;                 // five benched Pokémon must fit side by side
	if (hb * RATIO > maxBenchW) hb = maxBenchW / RATIO;
	const maxActiveW = W * 0.4;
	if (ha * RATIO > maxActiveW) ha = maxActiveW / RATIO;
	ha = Math.min(ha, 330); hb = Math.min(hb, 200);
	hh = Math.min(avail - 2 * ha - 2 * hb, 230, hh * 1.25);   // the hand takes what the table leaves, within reason
	return { mode: mode, ha: ha, hb: hb, hh: hh, col2: 0, k: k };
}
// The bar under the table has to hold whatever there is - counts with two digits, cards in the lost zone, the
// written-out "撤回" on a wide screen. It is made tighter one step at a time until nothing is cut off (app.css says
// what each step gives up; the last one is the undo button itself, which is also in the menu): ending the turn must
// never be the thing that does not fit.
const BAR_TIGHT = ["bar-t1", "bar-t2", "bar-t3", "bar-t4", "bar-t5", "bar-t6"];
// how high what is in an element is (the element itself may be stretched to fill its place)
function contentH(el) {
	let top = Infinity, bottom = -Infinity;
	for (const c of Array.from(el.children)) {
		if (c.offsetParent === null) continue;
		const r = c.getBoundingClientRect();
		if (r.height > 0) { top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); }
	}
	if (bottom < top) return 0;
	const cs = getComputedStyle(el);
	return bottom - top + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
}
function fitBar() {
	const bar = S.els && S.els.bar;
	if (!bar || !bar.firstChild) return;
	for (const c of BAR_TIGHT) bar.classList.remove(c);
	for (const c of BAR_TIGHT) { if (!barOver(bar)) break; bar.classList.add(c); }
}
// does something in the bar stick out of it? (Beside the hand - a wide table - its things are set against its right
// edge and stick out to the left, which the bar itself does not count as being too wide.)
function barOver(bar) {
	if (bar.scrollWidth > bar.clientWidth) return true;
	const r = bar.getBoundingClientRect();
	for (const c of Array.from(bar.children)) {
		if (c.offsetParent === null) continue;
		const q = c.getBoundingClientRect();
		if (q.width > 0 && (q.left < r.left - 0.5 || q.right > r.right + 0.5)) return true;
	}
	return false;
}
function layout() {
	const els = S.els;
	if (!els || !els.board) return;
	paintMat();
	// (what stands beside the table is said first: it decides how much room the table has)
	const mcs = getComputedStyle(els.main);
	const side = sidesOf(els.main.clientWidth - (parseFloat(mcs.paddingLeft) || 0) - (parseFloat(mcs.paddingRight) || 0), els.main.clientHeight - (parseFloat(mcs.paddingTop) || 0));
	els.main.classList.toggle("side-r", side.right > 0);
	els.main.classList.toggle("side-l", side.left > 0);
	const H = els.board.clientHeight, W = els.board.clientWidth;
	if (!H || !W) return;
	// (the way the table is laid out decides how high its bars are, so it is said first)
	const mode = modeOf(W, H);
	if (els.main.dataset.lay !== mode) els.main.dataset.lay = mode;
	els.main.classList.toggle("lay-low", mode === "rows" && H < 520);
	fitBar();
	const rv = els.rv && !els.rv.hidden ? els.rv.offsetHeight : 0, low = mode === "rows" && H < 520;
	// Stacked, the bar and the line of a recording are rows of their own. On a wide table they stand beside the hand
	// (the line over the buttons; on the low table it lies on the strip between the sides instead) and take no
	// height from the rows of Pokémon - unless the two together are higher than the hand.
	const z = mode === "rows"
		? sizes(W, H, els.top.offsetHeight + els.mid.offsetHeight, parseFloat(getComputedStyle(els.handwrap).paddingBottom) || 0, contentH(els.bar) + (rv && !low ? rv + 10 : 0))
		: sizes(W, H, els.top.offsetHeight + els.mid.offsetHeight + els.bar.offsetHeight + rv, parseFloat(getComputedStyle(els.handwrap).paddingBottom) || 0, 0);
	const ha = z.ha, hb = z.hb, hh = z.hh;
	const st = els.board.style;
	st.setProperty("--ha", Math.floor(ha) + "px");
	st.setProperty("--hb", Math.floor(hb) + "px");
	st.setProperty("--hh", Math.floor(hh) + "px");
	st.setProperty("--col2", z.col2 + "px");
	st.setProperty("--gap", z.k.gap + "px");
	// (what is written on a Pokémon that is in play - its HP above all - is never smaller than small print)
	st.setProperty("--fa", Math.max(11, Math.min(18, ha * RATIO * 0.105)).toFixed(1) + "px");
	st.setProperty("--fb", Math.max(11, Math.min(13, hb * RATIO * 0.15)).toFixed(1) + "px");
	st.setProperty("--fh", Math.max(8, Math.min(16, hh * RATIO * 0.105)).toFixed(1) + "px");
	fitBar();
	fanHand();
}
// A note at the table - "your turn", a toss - lies on the strip between the two sides, where no card is (app.css,
// #toasts). Where that strip is at this moment is said when a note is about to appear (ui.js, App.toast).
App.toastPlace = function () {
	const els = S.els;
	if (!S.mounted || !els || !els.mid) return;
	const mr = els.mid.getBoundingClientRect();
	// (written on the body, not on the page's root: the root carries the colours of the look and nothing else - theme.js)
	if (mr.height > 0) document.body.style.setProperty("--toast-y", Math.round(mr.top + mr.height / 2) + "px");
};
// The hand as a fan (2.1.0). A few cards lie side by side; more of them lie over one another, each showing a strip
// wide enough for a finger; when even that does not fit, the row scrolls. While everything fits, the cards lean
// outwards a little, as cards held in a hand do. None of this is needed to play: a card is chosen by a tap.
function fanHand() {
	const els = S.els;
	if (!els || !els.hand) return;
	const cards = Array.from(els.hand.querySelectorAll(".hand-card")), n = cards.length;
	if (!n) return;
	const cs = getComputedStyle(els.hand), W = els.hand.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
	const w = cards[0].offsetWidth, gap = 8;
	if (!w || W <= 0) return;
	let step = w + gap, fits = true;
	if (n > 1 && n * w + (n - 1) * gap > W) {
		const least = Math.max(44, w * 0.3);                               // (what is left to see of a card is wide enough for a finger)
		step = (W - w) / (n - 1);
		if (step < least) { step = least; fits = false; }
	}
	// How far the cards lean: more with more cards, but never so far that a corner leaves the tray - a card turns
	// about the lower corner on its outer side (nothing of it sinks below the row), its upper outer corner may reach
	// into the tray's side padding, and the ends of the row lie lower than its middle by less than the padding below.
	const hCard = cards[0].offsetHeight, padB = parseFloat(cs.paddingBottom) || 0, padX = parseFloat(cs.paddingLeft) || 0;
	// (6: the mark of a card that has just come sticks out of its corner a little, and a point to spare)
	const maxLean = Math.asin(Math.min(1, Math.max(0, padX - 6) / Math.max(1, hCard))) * 180 / Math.PI;
	const mid = (n - 1) / 2, spread = fits && n > 1 ? Math.min(14, 2.2 * (n - 1), 2 * maxLean) : 0;
	const arc = Math.max(0, Math.min(6, w * 0.06, padB - 1));
	cards.forEach(function (c, i) {
		const t = mid ? (i - mid) / mid : 0;                               // -1 at the left end .. 1 at the right
		c.style.marginLeft = i ? Math.floor(step - w) + "px" : "";         // (rounded down: the row never comes out wider than its room)
		c.style.setProperty("--rot", (spread ? t * spread / 2 : 0).toFixed(2) + "deg");
		c.style.setProperty("--dy", (spread ? t * t * arc : 0).toFixed(1) + "px");
		c.style.setProperty("--ox", spread && t < 0 ? "0%" : (spread && t > 0 ? "100%" : "50%"));      // (the lower OUTER corner: the inner one rises)
	});
	els.hand.classList.toggle("fan-over", step < w);
	els.hand.classList.toggle("fan-scroll", !fits);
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
	// (every piece says what it stands for - "data-z": side-l, side-r, top, mid, bar, hand, ob 0..4, oa, st, ma, mb 0..4, h 0..)
	const put = function (cls, x, y, w, hh, z) { box.appendChild(h("i", { class: cls, "data-z": z || "", style: { left: x.toFixed(1) + "px", top: y.toFixed(1) + "px", width: Math.max(0, w).toFixed(1) + "px", height: Math.max(0, hh).toFixed(1) + "px" } })); };
	const edge = function (side) {                               // what the screen keeps free at its top / bottom edge
		const probe = h("div", { style: "position:fixed;left:0;top:0;width:0;visibility:hidden;height:env(safe-area-inset-" + side + ", 0px)" });
		document.body.appendChild(probe);
		const v = probe.offsetHeight || 0;
		probe.remove();
		return v;
	};
	const top = edge("top"), bottom = edge("bottom");
	// (beside the table on a wide window: the card that is looked at; on a very wide one the record too - app.css)
	const side = sidesOf(W, H - top), right = side.right, left = side.left;
	const bw = Math.min(1480, W - left - right), bx = left + (W - left - right - bw) / 2, bh = H - top;
	if (left) put("sk-bar", 0, 0, left, H, "side-l");
	if (right) put("sk-bar", W - right, 0, right, H, "side-r");
	const mode = modeOf(bw, bh), k = metrics(bw, bh, mode), gap = k.gap;
	const z = sizes(bw, bh, k.top + k.mid + k.bar, bottom);
	const aw = z.ha * RATIO, sw = z.hb * RATIO;
	// n cards of one height side by side: centred in [x0, x0 + room], or ending at its right edge
	const row = function (x0, room, y, n, hh, atEnd, z) {
		const w = hh * RATIO, all = n * w + (n - 1) * gap, x = atEnd ? x0 + room - all : x0 + (room - all) / 2;
		for (let i = 0; i < n; i++) put("sk-slot", x + i * (w + gap), y, w, hh, n > 1 ? z + i : z);
	};
	// the hand: a few cards side by side in the middle of what is left for it
	const hand = function (x0, room, y, padTop) {
		const hh = Math.min(z.hh, H - y - bottom - padTop - 6), hw = hh * RATIO;
		if (hh <= 0) return;
		const n = Math.max(1, Math.min(5, Math.floor((room - 24 + 8) / (hw + 8))));
		const x = x0 + (room - n * hw - (n - 1) * 8) / 2;
		for (let i = 0; i < n; i++) put("sk-slot", x + i * (hw + 8), y + padTop, hw, hh, "h" + i);
	};
	let y = top;
	if (top) put("sk-bar", bx, 0, bw, top, "edge");
	put("sk-bar", bx, y, bw, k.top, "top"); y += k.top;
	if (mode === "rows") {
		// each side is one row: its Bench, ending where its Active Pokémon begins; beside the opponent's Active Pokémon the Stadium
		const col1 = bw - z.col2, rowH = z.ha + 2 * k.pv, ax = bx + col1 + (z.col2 - aw - 10 - sw) / 2;
		const side = function (y0, who) {
			row(bx + 8, col1 - 10, y0 + k.pv + (z.ha - z.hb) / 2, 5, z.hb, true, who + "b");
			put("sk-slot", ax, y0 + k.pv, aw, z.ha, who + "a");
			if (who === "o") put("sk-slot", ax + aw + 10, y0 + k.pv + (z.ha - z.hb) / 2 + 8, sw, z.hb, "st");
		};
		side(y, "o"); y += rowH;
		put("sk-bar", bx, y, bw, k.mid, "mid"); y += k.mid;
		side(y, "m"); y += rowH;
		put("sk-hand", bx, y, col1, H - y, "hand");
		put("sk-bar", bx + col1, y, z.col2, H - y, "bar");         // (the buttons stand beside the hand)
		hand(bx, col1, y, k.handPad - 4);
		return box;
	}
	row(bx + 8, bw - 16, y + 5, 5, z.hb, false, "ob"); y += z.hb + 10;
	row(bx + 8, bw - 16, y + 6, 1, z.ha, false, "oa");
	put("sk-slot", bx + bw / 2 + aw / 2 + (bw / 2 - aw / 2 - sw) / 2, y + 6 + (z.ha - z.hb) / 2, sw, z.hb, "st");     // the Stadium, beside the opponent's Active Pokémon
	y += z.ha + 12;
	put("sk-bar", bx, y, bw, k.mid, "mid"); y += k.mid;
	row(bx + 8, bw - 16, y + 6, 1, z.ha, false, "ma"); y += z.ha + 12;
	row(bx + 8, bw - 16, y + 5, 5, z.hb, false, "mb"); y += z.hb + 10;
	put("sk-bar", bx, y, bw, k.bar, "bar"); y += k.bar;
	put("sk-hand", bx, y, bw, H - y, "hand");
	hand(bx, bw, y, 12);
	return box;
};
let layoutTimer = 0;
// a table that changes its size ends whatever is moving on it (also what began before the new sizes were worked out)
function onResize() { fxStop(); clearTimeout(layoutTimer); layoutTimer = setTimeout(function () { fxStop(); layout(); }, 80); }
document.addEventListener("visibilitychange", function () { if (document.hidden) fxStop(); });
window.addEventListener("resize", onResize);
window.addEventListener("orientationchange", onResize);

// ------------------------------------------------------------------ the loop
function stopAI() { if (S.aiTimer) { clearTimeout(S.aiTimer); S.aiTimer = 0; } thinking(false); }
// the highest level takes a moment before it moves: the table says so while it does
function thinking(on) { if (S.els && S.els.main) S.els.main.classList.toggle("thinking", !!on); }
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
	if (S.review) { reviewProceed(m, p); return; }                         // a recording that is watched goes its own way
	if (m.error) { showBroken(); return; }
	// a position played again (win in this turn): once the turn has passed to the opponent it was not won
	if (m.opts.puzzle && p.type !== "over" && m.gsm.game_state.turn_number > m.opts.puzzle.turn) { stopAI(); closePrompt(); overPuzzle(m, null); return; }
	if (p.type === "over") { finish(); return; }
	// the fifth level: what its looks came to in the turn it has just played is kept with the match in progress
	// (the match is otherwise kept when the player does something), so that a reload does not make it think again
	if ((p.type === "prompt" || p.type === "main") && m.ai && m.ai.$deep && m.ai.$deep.made.length !== S.looksKept) { S.looksKept = m.ai.$deep.made.length; if (!isTutor(m)) keep(m); }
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
	// (a recording that is watched: its buttons - the tap ends what is being shown and then does what the button does)
	const rv = t.closest('[data-act^="rv-"]');
	if (rv) return '[data-act="' + rv.dataset.act + '"]';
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
	if (p.type === "ai" || S.review) wait = "all";                         // (a recording: every step is watched to its end before the next)
	else if (S.actor === HUMAN && (p.type === "main" || (p.type === "prompt" && !plan.pre.length))) wait = "none";
	const told = plan.post.some(function (b) { return b.t === "banner" && b.who === HUMAN; });      // the table itself says that it is the player's turn
	S.fx.play(plan, { paint: paint, done: function () { proceed(m, p, told); }, wait: wait });
	return true;
}
function scheduleAI(fast) {
	if (S.aiTimer || !S.match) return;
	// with animations on, showing each move is the pause; without, the pause is all there is to see it by
	const delay = fast ? 0 : (fxOn() ? [200, 120, 50] : [1050, 620, 200])[core.prefs().aiSpeed] || (fxOn() ? 120 : 620);
	S.aiTimer = setTimeout(function step() {
		S.aiTimer = 0;
		const m = S.match;
		if (!m || !S.mounted || S.undoing) return;
		// The fifth level thinks before it moves. It is given a slice at a time (one line of play tried out, as a
		// rule), and the page gets to draw and to hear a tap in between.
		let more = false;
		try { more = !!m.thinkAI && m.thinkAI(24); } catch (e) { more = false; }
		if (more) { thinking(true); S.thinks = (S.thinks || 0) + 1; S.aiTimer = setTimeout(step, 0); return; }
		thinking(false);
		const before = m.log.length;
		let ok = false;
		try { ok = m.stepAI(); } catch (e) { m.error = e; }
		if (!ok && !m.error && !m.over) { S.stall++; if (S.stall > 4) { if (S.review) reviewRest(m, "broken"); else showStuck(); return; } } else S.stall = 0;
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
	if (m.opts.branch) { overBranch(m, res); return; }                     // played on from a step of a recording: neither
	if (m.opts.puzzle) { overPuzzle(m, res); return; }                     // a position played again: neither
	const st = m.gsm.game_state;
	const level = m.level;
	const before = core.progress(m.opts.playerDeck);
	S.ended = { rec: null, mark: null };
	if (!m.conceded || st.turn_number > 0) {
		S.ended.mark = core.recordMark(m.opts.playerDeck);
		const t = Date.now();
		S.ended.rec = { t: t, me: Number(m.opts.playerDeck), ai: Number(m.opts.aiDeck), meName: App.deckName(m.opts.playerDeck), aiName: App.deckName(m.opts.aiDeck), win: res.win, turns: res.turns, reason: App.zhResult(res.win, res.reason), raw: String(res.reason || ""), first: st.first_player_index === HUMAN, level: level };
		// the recording of the match (2.0.0): kept beside the record, which names it (rid)
		let made = null;
		try { made = core.recMake(m, t); } catch (e) { made = null; }
		if (made) { S.ended.rec.rid = made.id; S.ended.made = made; S.ended.saving = core.recSave(made); }
		core.addRecord(S.ended.rec);
		// a match of the gym challenge or of a tournament (2.0.0): the result is passed on - a badge, the next round
		if (m.opts.mode) S.ended.mode = core.modeResult(m.opts.mode, res.win, m.opts.playerDeck, App.deckName(m.opts.playerDeck), t);
	}
	core.dropCurrent();
	const league = m.opts.mode && S.ended.mode && App.leagueOver ? App.leagueOver(m.opts.mode, S.ended.mode) : null;
	const lit = res.win && before.wins[level - 1] === 0 && core.progress(m.opts.playerDeck).wins[level - 1] > 0;      // this win lit a colour
	const opts = { playerDeck: Number(m.opts.playerDeck), aiDeck: Number(m.opts.aiDeck), first: m.opts.first, level: level };
	const seed = m.seed;
	const L = App.levelInfo(level);
	S.overSheet = App.sheet({ title: res.win ? T("你赢了") : T("这局输了"), sub: T("{0} · 共 {1} 回合", App.zhResult(res.win, res.reason), res.turns), closable: false, modal: true, peek: true, pillLabel: T("回到结算"), className: "sheet-over " + (res.win ? "win" : "lose"),
		body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? T("胜") : T("负") }), h("p", { text: T("{0}  对  {1}", App.deckName(opts.playerDeck), App.deckName(opts.aiDeck)) }),
			h("p", { class: "over-lv" }, T("对手水平 "), App.levelChip(level, L.name + " · " + L.word)),
			lit ? h("p", { class: "over-lit lv" + level }, T.nodes("「{0}」点亮了{1}！", App.deckName(opts.playerDeck), App.levelChip(level))) : null,
			league ? h("p", { class: "over-league " + league.cls, "data-league": league.go }, league.pic, h("span", { text: league.line })) : null,
			h("p", { class: "over-marks" }, T("这副卡组 "), App.deckMarks(opts.playerDeck)),
			// the last step can still be taken back: this result is then struck from the records, and the match goes on;
			// and the match can be watched again from its recording
			h("p", { class: "over-undo" }, undoInfo() ? undoButton("btn btn-ghost btn-sm btn-undo", T("撤回上一步，接着打")) : null,
				S.ended.made ? h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "review", onclick: function () { const made = S.ended && S.ended.made; if (made) App.reviewOpen({ body: made.body, decks: made.body.d.map(function (k) { return made.decks[k]; }) }); } }, icon("play"), h("span", { text: T("回看这一局") })) : null,
				S.ended.made ? h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "analyze", onclick: function () { const made = S.ended && S.ended.made; if (made) App.analyzeOpen({ body: made.body, decks: made.body.d.map(function (k) { return made.decks[k]; }) }); } }, icon("search"), h("span", { text: T("分析这一局") })) : null)),
		buttons: league ? [
			{ label: T("回首页"), kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go(""); } },
			{ label: league.label, kind: "primary", grow: true, onClick: function (s) { s.close(); endMatch(); App.go(league.go); } },
		] : [
			{ label: T("回首页"), kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go(""); } },
			{ label: T("同样的起手再打"), kind: "plain", onClick: function (s) { s.close(); App.startMatch(Object.assign({ seed: seed }, opts)); } },
			{ label: T("再来一局"), kind: "primary", grow: true, onClick: function (s) { s.close(); App.startMatch(opts); } },
		] });
}
// ------------------------------------------------------------------ recordings (2.0.0)
// A finished match is kept as a recording (core.js): its decks, its seed, the player's inputs. Watching it puts the
// same match on this table again and makes the recorded inputs one step of the player at a time - a step being what
// "undo" takes back: an action with the choices it brought along, or a choice that came by itself. What happens in
// between (the opponent's moves, the animations) happens as in play. The table is only looked at while a recording
// runs; "play on from here" turns it into an ordinary match at the step it stands at - one that is never written
// to the records and lights no colour (m.opts.branch).
//   S.review: { id, body, decks: the recording; steps: the player's steps [{ at, kind, name, turn, who }]; total: how
//   many inputs of the recording fit this version; fits: all of them, and to the same end; target: inputs are made
//   until the journal is this long (-1: at rest); at: why it rests ("step", "end", "over", "broken");
//   auto: it goes on by itself; busy: the table is being set up at another step; timer }
function recOpts(R, extra) {
	const b = R.body;
	return Object.assign({ playerDeck: b.me, aiDeck: b.ai, decks: R.decks, seed: b.seed, first: b.first, level: b.level, legacy: !!b.legacy, looks: b.looks }, extra || {});
}
// the whole recording played through once, unseen: which steps it has, and whether it still comes out as it did
function reviewPrepare(r) {
	const m = new core.Match(recOpts(r));
	let res = null, steps = [], end = [0, 0], broke = false;
	try {
		m.start();
		res = m.replay(r.body.journal);
		m.catchUp();
		steps = m.steps.map(function (s) { return { at: s.at, kind: s.kind, name: s.name, turn: s.turn, who: s.who }; });
		end = [m.logCount | 0, m.logSum | 0];
		broke = !!m.error;
	} finally { try { m.dispose(); } catch (e) { /* ignore */ } }
	const total = res ? res.applied : 0;
	const fits = !!res && res.complete && !broke && (!r.body.end || (end[0] === r.body.end[0] && end[1] === r.body.end[1]));
	return { id: String(r.body.id || ""), body: r.body, decks: r.decks, steps: steps.filter(function (s) { return s.at < total; }), total: total, fits: fits, target: -1, at: "", auto: false, busy: false, timer: 0 };
}
// Opens a recording on the table. what: the id of one that is stored, or { body, decks } (the match that has just
// ended); cut: the input to begin at (0: the start). The match that is on the table is put away first - the engine
// runs one at a time; an unfinished one stays saved and can be taken up again afterwards. -> a promise of true / false
App.reviewOpen = function (what, cut) {
	const note = App.toast(T("正在载入录像…"), 20000, "now");
	const got = typeof what === "string" ? core.recLoad(what) : Promise.resolve(what && what.body && what.decks ? what : null);
	return got.then(function (r) {
		if (!r) {
			note.remove();
			App.toast(T("这局的录像已经不在了"), 2600, "bad");
			if (typeof what === "string") core.recDrop(what).then(function () { App.render(); }); else App.render();
			return false;
		}
		return new Promise(function (resolve) {
			// (the note is drawn before the page is busy with the engine: two frames on, as for "undo")
			let begun = false;
			const begin = function () {
				if (begun) return;
				begun = true;
				App.closeAllSheets();
				endMatch();
				let R = null;
				try { R = reviewPrepare(r); } catch (e) { R = null; }
				note.remove();
				if (!R || (!R.total && r.body.journal.length)) { App.toast(T("这局录像在现在的版本里放不了"), 3000, "bad"); App.render(); resolve(false); return; }
				S.review = R;
				if (!reviewSet(Math.max(0, Math.min(R.total, Math.floor(Number(cut)) || 0)))) { endMatch(); App.toast(T("这局录像在现在的版本里放不了"), 3000, "bad"); App.render(); resolve(false); return; }
				if (!R.fits) App.toast(r.body.v && r.body.v !== App.version ? T("这局是 {0} 版录的，这一版只能放到第 {1} 步", r.body.v, R.steps.length) : T("这局录像只能放到第 {0} 步", R.steps.length), 3600);
				App.go("battle");
				resolve(true);
			};
			requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(begin, 0); }); });
			setTimeout(begin, 250);
		});
	});
};
App.reviewActive = function () { return !!S.review; };
// the table is set up afresh with the recording played up to `cut` inputs; false when that does not work
function reviewSet(cut) {
	const R = S.review;
	if (!R) return false;
	stopAI(); closePrompt();
	if (R.timer) { clearTimeout(R.timer); R.timer = 0; }
	if (S.fx) S.fx.clear();
	if (S.match) { try { S.match.dispose(); } catch (e) { /* ignore */ } }
	S.match = null; S.sel = null; S.target = null; S.legal = []; S.handIds = null; S.fresh = new Set(); S.overShown = false; S.stall = 0; S.ended = null; S.overSheet = null; S.undoing = false;
	S.shown = null; S.shownN = 0; S.actor = HUMAN;
	let m = null;
	try {
		m = new core.Match(recOpts(R));
		m.start();
		m.replay(R.body.journal.slice(0, cut));
		m.catchUp();
	} catch (e) { if (m) { try { m.dispose(); } catch (x) { /* ignore */ } } return false; }
	if (m.error) { try { m.dispose(); } catch (x) { /* ignore */ } return false; }
	attach(m);
	R.target = -1; R.at = ""; R.busy = false;
	S.logSeen = m.log.length; S.logPainted = 0; S.logTurn = -1;
	if (S.els && S.els.log) clear(S.els.log);
	S.lastTurnToast = m.gsm.game_state.turn_number;
	return true;
}
// to another step of the recording (back, or anywhere through the list): the table is set up again there
function reviewGoto(cut) {
	const R = S.review;
	if (!R || R.busy) return;
	cut = Math.max(0, Math.min(R.total, Math.floor(Number(cut)) || 0));
	R.auto = false; R.busy = true;
	if (R.timer) { clearTimeout(R.timer); R.timer = 0; }
	stopAI();
	App.clearToasts();
	if (S.els && S.els.spot) { S.els.spot.hidden = true; S.spot++; }
	paintReview();
	const note = App.toast(T("正在回到那一步…"), 20000, "now");
	let begun = false;
	const begin = function () {
		if (begun) return;
		begun = true;
		note.remove();
		if (S.review !== R) return;
		if (!reviewSet(cut)) { endMatch(); App.toast(T("这局录像在现在的版本里放不了"), 3000, "bad"); App.go("records"); return; }
		if (S.mounted) drive();
	};
	requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(begin, 0); }); });
	setTimeout(begin, 250);
}
// the step the recording stands before: how many of the player's steps are done
function reviewPos() {
	const R = S.review, m = S.match;
	if (!R || !m) return 0;
	const n = m.journal.length;
	let k = 0;
	while (k < R.steps.length && R.steps[k].at < n) k++;
	return k;
}
// where the step after this one begins (the end of the recording after the last)
function reviewNextCut() {
	const R = S.review, k = reviewPos();
	return k + 1 < R.steps.length ? R.steps[k + 1].at : R.total;
}
// what the table does while a recording is watched, in place of proceed()
function reviewProceed(m, p) {
	const R = S.review;
	if (!R || R.busy) return;
	if (m.error) { reviewRest(m, "broken"); return; }
	if (p.type === "over") { reviewRest(m, "over"); return; }
	if (p.type === "ai") {
		// (past the last input the opponent moves on only to the end the match really had)
		if (m.journal.length >= R.total && (R.body.gaveUp || !R.fits)) { reviewRest(m, "end"); return; }
		closePrompt(); tick();
		paintReview();
		scheduleAI();
		return;
	}
	closePrompt();
	if (R.target > m.journal.length && m.journal.length < R.total) { reviewFeed(m, p); return; }
	reviewRest(m, m.journal.length >= R.total ? "end" : "step");
}
// the next input of the recording is made
function reviewFeed(m, p) {
	const R = S.review, e = R.body.journal[m.journal.length];
	let said = "";
	if (p.type === "prompt") { try { said = choiceText(p.prompt, e[2]); } catch (x) { said = ""; } }
	S.actor = HUMAN;
	S.fresh.clear();
	let ok = false;
	try { ok = m.feed(e); } catch (x) { ok = false; }
	m.takeFailure();
	if (!ok) {
		// from here on the recording does not fit any more (another version made it): this is as far as it goes
		R.total = m.journal.length; R.fits = false;
		R.steps = R.steps.filter(function (s) { return s.at < R.total; });
		if (!m.error) App.toast(T("录像从这里对不上了"), 2600, "bad");
		drive();
		return;
	}
	if (said) App.toast(said, 1700);
	drive();
}
// it stands still: at a step, at its end, at the end of the match, or where it broke
function reviewRest(m, why) {
	const R = S.review;
	R.target = -1; R.at = why;
	thinking(false);
	paintReview();
	tick();
	if (R.timer) { clearTimeout(R.timer); R.timer = 0; }
	if (!R.auto) return;
	if (why !== "step") { R.auto = false; paintReview(); return; }
	R.timer = setTimeout(function () { R.timer = 0; if (S.review === R && R.auto && S.mounted) reviewStep(); }, [1500, 900, 400][core.prefs().aiSpeed] || 900);
}
// one step on
function reviewStep() {
	const R = S.review, m = S.match;
	if (!R || !m || R.busy || R.target >= 0 || R.at !== "step") return;
	R.target = reviewNextCut();
	R.at = "";
	paintReview();
	drive();
}
function reviewAuto() {
	const R = S.review;
	if (!R || R.busy) return;
	R.auto = !R.auto;
	if (!R.auto) { if (R.timer) { clearTimeout(R.timer); R.timer = 0; } paintReview(); return; }
	if (R.at === "step" && R.target < 0) reviewStep(); else paintReview();
}
function reviewBack() {
	const R = S.review, m = S.match;
	if (!R || !m || R.busy) return;
	// to where the last step that has begun, began: at rest that is the step before; while a step is being shown,
	// the step that is being shown
	const k = reviewPos();
	reviewGoto(k > 0 ? R.steps[k - 1].at : 0);
}
// what was chosen, in a few words: said as a recording goes by (the panel the choice was made in is not shown)
function choiceText(p, enc) {
	const nm = function (v) { const c = v && v.uid ? core.card(v.uid) : null; return c ? c.name : (v && v.name ? core.zhText(String(v.name)) : ""); };
	const names = function (list) {
		const n = list.filter(Boolean);
		return n.length ? T("选了：{0}", n.slice(0, 4).join(T("、")) + (n.length > 4 ? T(" 等 {0} 个", n.length) : "")) : T("没有选");
	};
	switch (p.kind) {
		case "starting_player_choice": return enc ? T("选了先攻") : T("选了后攻");
		case "mulligan_extra_draw": return enc ? T("多抽了 {0} 张", p.count) : T("没有多抽");
		case "setup_active": return names([nm(p.cards[enc])]);
		case "setup_bench": return (enc || []).length ? names(enc.map(function (i) { return nm(p.cards[i]); })) : T("备战区没有放");
		case "take_prize": return T("拿了第 {0} 张奖赏卡", Number(enc) + 1);
		case "send_out": case "heavy_baton_target": case "retreat_bench": return enc == null ? T("没有选") : names([p.slots[enc] ? nm(p.slots[enc].top) : ""]);
		case "retreat_energy": return enc == null ? T("没有选") : names(enc.map(function (i) { return nm(p.energies[i]); }));
		case "exp_share_target": return enc == null ? T("没有选") : names([p.slots[enc.s] ? nm(p.slots[enc.s].top) : ""]);
	}
	if (enc == null) return T("没有选");
	if (p.mode === "pick" || p.mode === "slots") {
		if (p.hidden) return enc.length ? T("选了 {0} 张", enc.length) : T("没有选");
		const of = function (i) {
			const d = (p.display || []).find(function (x) { return x.index === i; }) || (p.items || [])[i];
			return d ? (d.t === "card" ? nm(d.card) : (d.t === "slot" ? nm(d.slot.top) : App.zhPrompt(d.label || d.text || ""))) : "";
		};
		return enc.length ? names(enc.map(of)) : T("没有选");
	}
	if (p.mode === "assign") return enc.length ? T("分配了 {0} 张", enc.length) : T("没有选");
	if (p.mode === "counters") return T("放了伤害指示物");
	return "";
}
// The row over the hand (where the recording stands, what the player did next, "play on from here") and the buttons
// of the bar (the list of steps, back, by itself, one step on).
function paintReview() {
	const R = S.review, els = S.els, m = S.match;
	if (!R || !els || !els.rv || !m) return;
	const n = R.steps.length, moving = R.busy || R.target >= 0 || (R.at === "" && !!S.pend && S.pend.type === "ai");
	const atEnd = m.journal.length >= R.total;
	// k: how many steps are done - while one is being shown (its inputs are made, the opponent answers), that one counts
	let k = reviewPos(), showing = null;
	if (R.target >= 0) { let j = 0; while (j < n && R.steps[j].at < R.target) j++; if (j > 0) { showing = R.steps[j - 1]; k = j; } }
	const next = showing || (!atEnd && k < n ? R.steps[k] : null);
	let line = "";
	if (R.busy) line = T("正在回到那一步…");
	else if (R.at === "broken") line = T("放到这里出错了，后面的看不了");
	else if (R.at === "over") { const res = m.result(); line = res ? T("录像结束 · {0}", App.zhResult(res.win, res.reason)) : T("录像结束"); }
	else if (atEnd && R.target < 0 && !moving) line = !R.fits ? T("后面的部分在这一版里对不上了") : (R.body.gaveUp ? T("录像结束 · 你在这里认输了") : T("录像结束"));
	else if (showing) line = T("正在放：{0}", undoLabel(showing));
	else if (moving) line = T("对手在行动…");
	else if (next) line = T("你接下来：{0}", undoLabel(next));
	const was = els.rv.hidden;
	els.rv.hidden = false;
	els.main.classList.add("rv-on");
	clear(els.rv);
	const canBranch = !R.busy && R.target < 0 && !m.over && !m.error && (R.at === "step" || R.at === "end") && !!S.pend && (S.pend.type === "main" || S.pend.type === "prompt");
	els.rv.appendChild(h("div", { class: "rv-text" },
		h("b", null, T("回看 · 第 {0} / {1} 步", k, n), next && next.turn > 0 ? h("small", { text: T("第 {0} 回合", next.turn) }) : null),
		h("span", { text: line })));
	els.rv.appendChild(h("button", { type: "button", class: "btn btn-primary btn-sm", "data-act": "rv-branch", disabled: canBranch ? null : true, onclick: reviewBranch }, T("从这里接着打")));
	els.rv.appendChild(h("i", { class: "rv-prog", "aria-hidden": "true" }, h("i", { style: { width: (n ? Math.round(Math.min(1, k / n) * 100) : 0) + "%" } })));       // (2.1.0) how far through the recording this is
	const bar = els.bar.querySelector(".bar-rv");
	if (bar) {
		clear(bar);
		bar.appendChild(h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "rv-list", "aria-label": T("这一局的每一步"), title: T("这一局的每一步"), disabled: R.busy ? true : null, onclick: reviewList }, icon("log")));
		bar.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "rv-back", "aria-label": T("上一步"), title: T("上一步"), disabled: R.busy || m.journal.length === 0 ? true : null, onclick: reviewBack }, icon("back")));
		bar.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm" + (R.auto ? " on" : ""), "data-act": "rv-auto", "aria-label": R.auto ? T("暂停") : T("自动播放"), title: R.auto ? T("暂停") : T("自动播放"), "aria-pressed": R.auto ? "true" : "false",
			disabled: R.busy || (!R.auto && (atEnd || R.at === "over" || R.at === "broken")) ? true : null, onclick: reviewAuto }, icon(R.auto ? "pause" : "play")));
		bar.appendChild(h("button", { type: "button", class: "btn btn-sm btn-rv", "data-act": "rv-next", "aria-label": T("下一步"), disabled: moving || R.at !== "step" ? true : null, onclick: function () { const r = S.review; if (r) { r.auto = false; reviewStep(); } } },
			h("span", { class: "rv-word", text: T("下一步") }), icon("back", "flip")));
	}
	fitBar();
	if (was) layout();                                                      // (the row takes room: the cards are sized anew)
}
// every step of the recording, by turn; a tap sets the table up as it was before that step
function reviewList() {
	const R = S.review, m = S.match;
	if (!R || !m || R.busy) return;
	const cur = m.journal.length;
	const box = h("div", { class: "rv-list" });
	let sheet = null, head = null;
	const go = function (at) { sheet.close(); reviewGoto(at); };
	R.steps.forEach(function (s, k) {
		const hd = s.turn + ":" + s.who;
		if (hd !== head) { head = hd; box.appendChild(h("div", { class: "log-turn " + (s.who === HUMAN ? "mine" : "theirs"), text: s.turn > 0 ? T("第 {0} 回合 · {1}", s.turn, s.who === HUMAN ? T("你") : T("对手")) : T("准备阶段") })); }
		box.appendChild(h("button", { type: "button", class: "rv-step" + (s.at === cur ? " on" : (s.at < cur ? " done" : "")), "data-step": String(k), onclick: function () { go(s.at); } }, h("i", { text: String(k + 1) }), h("span", { text: undoLabel(s) })));
	});
	box.appendChild(h("button", { type: "button", class: "rv-step rv-step-end" + (cur >= R.total ? " on" : ""), "data-step": "end", onclick: function () { go(R.total); } }, h("i", null, icon("flag")), h("span", { text: R.fits ? (R.body.gaveUp ? T("你在这里认输了") : T("这一局的结尾")) : T("这一版能放到的地方") })));
	sheet = App.sheet({ title: T("这一局的每一步"), sub: T("点一步，牌桌回到做这一步之前"), className: "sheet-tall sheet-rv", body: box });
	setTimeout(function () { const on = box.querySelector(".rv-step.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "center" }); }, 40);
}
function reviewMenu() {
	const R = S.review, m = S.match;
	if (!R || !m) return;
	const s = App.sheet({ title: T("回看录像"), sub: T("{0}  对  {1}", R.body.names[0] || App.deckName(R.body.me), R.body.names[1] || App.deckName(R.body.ai)), body: h("div", { class: "menu" },
		h("button", { type: "button", class: "btn btn-plain", "data-act": "rv-list", onclick: function () { s.close(); reviewList(); } }, icon("log"), T("这一局的每一步")),
		h("button", { type: "button", class: "btn btn-plain", "data-act": "rv-start", disabled: m.journal.length === 0 ? true : null, onclick: function () { s.close(); reviewGoto(0); } }, icon("undo"), T("回到开头")),
		h("button", { type: "button", class: "btn btn-plain", "data-act": "analyze", onclick: function () { s.close(); App.analyzeOpen({ body: R.body, decks: R.decks }); } }, icon("search"), T("分析这一局")),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); showLog(); } }, icon("log"), T("对战记录")),
		h("button", { type: "button", class: "btn btn-plain", "data-act": "turn", onclick: function () { s.close(); showTurn(); } }, icon("target"), T("这个回合用过什么、还能做什么")),
		App.rules ? h("button", { type: "button", class: "btn btn-plain", "data-act": "rules", onclick: function () { s.close(); App.rules(); } }, icon("book"), T("规则速查")) : null,
		h("button", { type: "button", class: "btn btn-plain", onclick: function () {
			const p = core.prefs(); core.setPrefs({ images: !p.images }); App.dropImages(); s.close(); repaint(); App.toast(p.images ? T("已关掉卡图") : T("已打开卡图"));
		} }, icon("eye"), core.prefs().images ? T("关掉卡图（只看文字）") : T("打开卡图")),
		h("button", { type: "button", class: "btn btn-danger", "data-act": "rv-exit", onclick: function () { s.close(); reviewExit(); } }, icon("close"), T("退出回看"))) });
}
function reviewExit() { endMatch(); App.go("records"); }
// on a keyboard: → one step on, ← one back, the space bar lets it run by itself or stops it
document.addEventListener("keydown", function (e) {
	if (!S.review || !S.mounted || e.ctrlKey || e.metaKey || e.altKey) return;
	const t = e.target;
	if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
	if (document.querySelector(".sheet-wrap:not(.out), .insp:not(.out)")) return;
	const act = e.key === "ArrowRight" ? "rv-next" : (e.key === "ArrowLeft" ? "rv-back" : (e.key === " " || e.key === "Spacebar" ? "rv-auto" : ""));
	if (!act) return;
	e.preventDefault();
	const b = S.els && S.els.bar ? S.els.bar.querySelector('[data-act="' + act + '"]') : null;
	if (S.fx && S.fx.busy()) S.fx.skip();                                   // (as a tap would: what is being shown ends first)
	if (b && !b.disabled) b.click();
});
// "play on from here": the recording becomes a match of its own at the step it stands at
function reviewBranch() {
	const R = S.review, m = S.match;
	if (!R || !m || R.busy || R.target >= 0 || m.over || m.error) return;
	const go = function () {
		if (S.review !== R || S.match !== m) return;
		if (R.timer) { clearTimeout(R.timer); R.timer = 0; }
		m.opts.branch = { rid: R.id, cut: m.journal.length };
		S.review = null;
		if (S.els && S.els.rv) { S.els.rv.hidden = true; clear(S.els.rv); if (S.els.main) S.els.main.classList.remove("rv-on"); }
		core.saveCurrent(m);
		S.lastTurnToast = m.gsm.game_state.turn_number;
		App.toast(T("从这一步接着打：这一局不记入战绩，也不点亮颜色"), 3000);
		layout();
		drive();
	};
	if (core.loadCurrent()) App.confirm(T("从这里接着打，会放弃还没打完的那一局。"), T("接着打"), true).then(function (ok) { if (ok) go(); }); else go();
}
// the end of a match that was played on from a recording: no record, no colour - back to the recording, or home
function overBranch(m, res) {
	const b = m.opts.branch, level = m.level, L = App.levelInfo(level);
	S.ended = { rec: null, mark: null };
	core.dropCurrent();
	S.overSheet = App.sheet({ title: res.win ? T("你赢了") : T("这局输了"), sub: T("{0} · 共 {1} 回合", App.zhResult(res.win, res.reason), res.turns), closable: false, modal: true, peek: true, pillLabel: T("回到结算"), className: "sheet-over sheet-over-branch " + (res.win ? "win" : "lose"),
		body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? T("胜") : T("负") }), h("p", { text: T("{0}  对  {1}", m.deckNames[0], m.deckNames[1]) }),
			h("p", { class: "over-lv" }, T("对手水平 "), App.levelChip(level, L.name + " · " + L.word)),
			h("p", { class: "muted small over-branch", text: T("这一局是从录像里接着打的：不记入战绩，也不点亮颜色。") }),
			undoInfo() ? h("p", { class: "over-undo" }, undoButton("btn btn-ghost btn-sm btn-undo", T("撤回上一步，接着打"))) : null),
		buttons: [
			{ label: T("回首页"), kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go(""); } },
			b && b.rid && core.recHas(b.rid) ? { label: T("回到录像"), kind: "primary", grow: true, act: "rv-return", onClick: function (s) { s.close(); App.reviewOpen(b.rid, b.cut); } } : { label: T("看战绩"), kind: "primary", grow: true, onClick: function (s) { s.close(); endMatch(); App.go("records"); } },
		] });
}

// ------------------------------------------------------------------ after the match (2.0.0): analysis, positions
// A recording is gone through once more and looked at (core.analyze): turns in which the player could have won on
// the spot, and things that are simply so - Energy that was not attached, an attack that was not used. It is done
// in slices between which the page draws, on a match of its own: whatever is on the table is put away first (the
// engine runs one match at a time; an unfinished match stays saved). Every turn with a win that was not taken is
// kept as a position to be played again ("错题本", core.puzzle...).
let analysis = null;             // { job, timer, sheet } while one is under way
function analysisStop() {
	if (!analysis) return;
	const a = analysis;
	analysis = null;
	if (a.timer) clearTimeout(a.timer);
	try { a.job.cancel(); } catch (e) { /* ignore */ }
	if (a.sheet && !a.sheet.closed) a.sheet.close("stop");
}
const reports = new Map();       // recording -> its report, for as long as the page is open
// what: the id of a recording that is stored, or { body, decks }. -> a promise of the report, or of null
App.analyzeOpen = function (what) {
	const got = typeof what === "string" ? core.recLoad(what) : Promise.resolve(what && what.body && what.decks ? what : null);
	return got.then(function (rec) {
		if (!rec) { App.toast(T("这局的录像已经不在了"), 2600, "bad"); return null; }
		const known = reports.get(rec.body.id);
		if (known) { App.closeAllSheets(); showReport(rec, known); return known; }
		return new Promise(function (resolve) {
			App.closeAllSheets();
			endMatch();
			if (S.mounted) App.go("records", true);                            // (at once: a page that is drawn later would take the sheet below away)
			const bar = h("i"), text = h("p", { class: "muted small an-count" });
			const sheet = App.sheet({ title: T("正在分析这一局"), sub: T("{0}  对  {1}", rec.body.names[0], rec.body.names[1]), className: "sheet-an-run", closable: false, modal: true,
				body: [h("div", { class: "an-bar" }, bar), text, h("p", { class: "muted small", text: T("把这一局从头再走一遍，在离胜利很近的回合里找有没有当回合就能赢的走法。") })],
				buttons: [{ label: T("取消"), kind: "plain", grow: true, onClick: function () { analysisStop(); resolve(null); } }] });
			let job = null;
			try { job = core.analyze(rec); } catch (e) { job = null; }
			if (!job) { sheet.close("fail"); App.toast(T("这局录像在现在的版本里放不了"), 3000, "bad"); resolve(null); return; }
			const me = analysis = { job: job, timer: 0, sheet: sheet };
			const tick = function () {
				me.timer = 0;
				if (analysis !== me) return;
				let done = false;
				try { done = job.step(28); } catch (e) { done = true; }
				const pr = job.progress();
				bar.style.width = (pr[1] ? Math.round(pr[0] / pr[1] * 100) : 100) + "%";
				text.textContent = T("第 {0} / {1} 步", pr[0], pr[1]);
				if (!done) { me.timer = setTimeout(tick, 0); return; }
				analysis = null;
				const rep = job.report;
				reports.set(rec.body.id, rep);
				// the turns with a win that was not taken are kept as positions
				let chain = Promise.resolve();
				rep.puzzles = [];
				for (const miss of rep.missed) chain = chain.then(function () { return core.puzzleAdd(rec, miss); }).then(function (id) { rep.puzzles.push(id || ""); }, function () { rep.puzzles.push(""); });
				chain.then(function () { if (!sheet.closed) sheet.close("done"); showReport(rec, rep); resolve(rep); });
			};
			// (the sheet is drawn first)
			requestAnimationFrame(function () { me.timer = setTimeout(tick, 30); });
			setTimeout(function () { if (analysis === me && !me.timer) me.timer = setTimeout(tick, 0); }, 300);
		});
	});
};
App.analysisBusy = function () { return !!analysis; };
// a line of play, step by step, in words
function lineSteps(L) {
	const nm = function (u) { const c = u ? core.card(u) : null; return c ? c.name : T("宝可梦"); };
	const atk = function (u, i) { const c = u ? core.card(u) : null, a = c && c.attacks ? c.attacks[i] : null; return a ? a.name : T("招式"); };
	const abil = function (u, i) { const c = u ? core.card(u) : null, a = c && c.abilities ? c.abilities[i] : null; return a ? a.name : T("特性"); };
	const out = [];
	switch (L.kind) {
		case "attack": out.push(T("用「{0}」的招式「{1}」。", nm(L.by), atk(L.by, L.attack))); break;
		case "granted_attack": out.push(T("用战斗宝可梦得到的招式。")); break;
		case "play_trainer": out.push(T("使用「{0}」。", nm(L.card))); break;
		case "play_stadium": out.push(T("放出竞技场「{0}」。", nm(L.card))); break;
		case "attach_energy": out.push(T("给「{0}」贴「{1}」。", nm(L.target), nm(L.card))); break;
		case "attach_tool": out.push(T("给「{0}」装上「{1}」。", nm(L.target), nm(L.card))); break;
		case "evolve": out.push(T("把「{0}」进化成「{1}」。", nm(L.target), nm(L.card))); break;
		case "play_basic_to_bench": out.push(T("把「{0}」放到备战区。", nm(L.card))); break;
		case "retreat": out.push(L.target ? T("撤退，换「{0}」上场。", nm(L.target)) : T("让战斗宝可梦撤退。")); break;
		case "use_ability": out.push(T("用「{0}」的特性「{1}」。", nm(L.source), abil(L.source, L.ability))); break;
		default: out.push(T("先做一步准备。"));
	}
	if (L.then) out.push(T("用「{0}」的招式「{1}」。", nm(L.then.by), atk(L.then.by, L.then.attack)));
	return out;
}
App.lineSteps = lineSteps;
const SLIP_TEXT = { energy: T("手里有能贴的能量，没贴就结束了回合"), attack: T("能用招式，却直接结束了回合"), ko: T("有招式预计能击倒对手的战斗宝可梦，却结束了回合"), weaker: T("用了一个招式，而另一个招式预计能击倒") };
function showReport(rec, rep) {
	const b = rec.body, stored = typeof b.id === "string" && core.recHas(b.id);
	const open = function (cut) { return function () { sheet.close(); App.reviewOpen(stored ? b.id : rec, cut); }; };
	const body = h("div", { class: "an" });
	if (!rep.fits) body.appendChild(h("p", { class: "an-warn", text: T("这局录像和现在的版本对不上，只分析到了第 {0} 步。", rep.done) }));
	// wins that were there to be had
	body.appendChild(h("h3", { class: "sec-title", text: T("当回合能赢却没赢") }));
	if (!rep.missed.length) body.appendChild(h("p", { class: "an-none", text: rep.looked ? T("没有发现。离胜利很近的 {0} 个决定都看过了。", rep.looked) : T("没有发现：这一局没有走到离胜利很近的地方。") }));
	rep.missed.forEach(function (miss, i) {
		const pid = (rep.puzzles || [])[i] || "";
		const ans = h("ol", { class: "an-line", hidden: true });
		for (const s of lineSteps(miss.line)) ans.appendChild(h("li", { text: s }));
		const show = h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "an-answer", onclick: function () { ans.hidden = !ans.hidden; show.lastChild.textContent = ans.hidden ? T("看走法") : T("收起走法"); } }, icon("eye"), h("span", { text: T("看走法") }));
		body.appendChild(h("div", { class: "an-miss", "data-turn": String(miss.turn) },
			h("p", null, h("b", { text: T("第 {0} 回合", miss.turn) }), h("span", { text: T("这个回合有一条能直接赢的走法。") })),
			h("div", { class: "btn-row" },
				pid ? h("button", { type: "button", class: "btn btn-tint btn-sm", "data-act": "an-puzzle", onclick: function () { sheet.close(); App.puzzleOpen(pid); } }, icon("target"), T("自己再打一次")) : null,
				h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "an-goto", onclick: open(miss.cut) }, icon("play"), T("回到那一刻")), show),
			ans));
	});
	if (rep.missed.length) body.appendChild(h("p", { class: "muted small", text: T("这 {0} 个回合已经放进错题本。", rep.missed.length) }));
	// slips
	body.appendChild(h("h3", { class: "sec-title", text: T("可以留意的地方") }));
	const by = {};
	for (const s of rep.slips) (by[s.kind] = by[s.kind] || []).push(s);
	const kinds = ["ko", "weaker", "attack", "energy"].filter(function (k) { return by[k]; });
	if (!kinds.length) body.appendChild(h("p", { class: "an-none", text: T("没有：每个回合都贴了能贴的能量，能用招式的回合也都用了。") }));
	for (const k of kinds) {
		const row = h("div", { class: "an-slip", "data-slip": k }, h("p", null, h("b", { text: T("{0} 次", by[k].length) }), h("span", { text: SLIP_TEXT[k] })));
		const chips = h("div", { class: "an-turns" });
		for (const s of by[k].slice(0, 12)) chips.appendChild(h("button", { type: "button", class: "chip", "data-act": "an-goto", onclick: open(s.cut) }, T("第 {0} 回合", s.turn)));
		if (by[k].length > 12) chips.appendChild(h("span", { class: "muted small", text: "+" + (by[k].length - 12) }));
		row.appendChild(chips);
		body.appendChild(row);
	}
	body.appendChild(h("p", { class: "an-sum", text: T("你一共有 {0} 个回合：{1} 个回合贴了能量，{2} 个回合用了招式。", rep.turns, rep.attached, rep.attacked) }));
	body.appendChild(h("p", { class: "muted small", text: T("这里只说查得出来的事：能直接赢的走法是在牌桌的副本上试出来的（看不到的牌重新发过几次都能赢才算，要投硬币的不算）；别的几条只是照实列出来，不等于那样打一定不对。点一个回合，可以回到那一刻看牌桌。") }));
	const sheet = App.sheet({ title: T("这一局的分析"), sub: T("{0}  对  {1}", b.names[0], b.names[1]), className: "sheet-tall sheet-an", body: body,
		buttons: [{ label: T("回看这一局"), kind: "plain", onClick: open(0) }, { label: T("好"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }] });
	return sheet;
}
// A position is set up on the table to be played again: win in this turn. -> a promise of true / false
App.puzzleOpen = function (id) {
	const note = App.toast(T("正在摆好牌桌…"), 20000, "now");
	return core.puzzleLoad(id).then(function (p) {
		if (!p) { note.remove(); App.toast(T("这个残局已经不在了"), 2600, "bad"); core.puzzleDrop(id).then(function () { App.render(); }); return false; }
		return new Promise(function (resolve) {
			let begun = false;
			const begin = function () {
				if (begun) return;
				begun = true;
				App.closeAllSheets();
				endMatch();
				const b = p.body;
				let m = null, r = null;
				try {
					m = new core.Match({ playerDeck: b.me, aiDeck: b.ai, decks: p.decks, seed: b.seed, first: b.first, level: b.level, legacy: !!b.legacy, looks: b.looks, puzzle: { id: b.id, turn: b.turn, cut: b.journal.length, line: b.line } });
					m.start();
					r = m.replay(b.journal);
					m.catchUp();
				} catch (e) { r = null; }
				note.remove();
				if (!m || !r || !r.complete || m.error || m.over || m.pending().type !== "main") {
					if (m) { try { m.dispose(); } catch (e) { /* ignore */ } }
					App.toast(T("这个残局在现在的版本里摆不出来"), 3000, "bad"); App.render(); resolve(false); return;
				}
				attach(m);
				S.logSeen = m.log.length;
				S.lastTurnToast = m.gsm.game_state.turn_number;
				App.go("battle");
				resolve(true);
			};
			requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(begin, 0); }); });
			setTimeout(begin, 250);
		});
	});
};
// the row over the hand while a position is played: what is asked, and a way to the answer
function paintPuzzle() {
	const els = S.els, m = S.match;
	if (!els || !els.rv || !m || !m.opts.puzzle) return;
	const was = els.rv.hidden;
	els.rv.hidden = false;
	els.main.classList.add("rv-on");
	clear(els.rv);
	els.rv.classList.add("b-puzzle");
	els.rv.appendChild(h("div", { class: "rv-text" }, h("b", { text: T("残局 · 第 {0} 回合", m.opts.puzzle.turn) }), h("span", { text: T("在这个回合里赢下这一局") })));
	els.rv.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "pz-answer", onclick: puzzleAnswer }, T("看走法")));
	if (was) layout();
}
function puzzleAnswer() {
	const m = S.match;
	if (!m || !m.opts.puzzle) return;
	const ol = h("ol", { class: "an-line" });
	for (const s of lineSteps(m.opts.puzzle.line)) ol.appendChild(h("li", { text: s }));
	App.sheet({ title: T("一种能赢的走法"), sub: T("按牌桌副本上试出来的；也许还有别的走法"), className: "sheet-pz-answer", body: [ol, h("p", { class: "muted small", text: T("卡牌要你做选择的地方，照着能赢的方向选。") })],
		buttons: [{ label: T("知道了"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }] });
}
// the end of a try at a position: res is the result of the match, or null when the turn passed without a win
function overPuzzle(m, res) {
	const pz = m.opts.puzzle, won = !!(res && res.win);
	if (S.overShown && S.overSheet && !S.overSheet.closed) return;
	S.overShown = true;
	S.ended = { rec: null, mark: null };
	const noted = core.puzzleNote(pz.id, won);
	const ol = h("ol", { class: "an-line", hidden: true });
	for (const s of lineSteps(pz.line)) ol.appendChild(h("li", { text: s }));
	S.overSheet = App.sheet({ title: won ? T("解出来了") : T("这次没赢下来"), sub: won ? T("第 {0} 回合就赢下了这一局", pz.turn) : (res ? T("这一局输了") : T("回合过去了，这一局还没赢")), closable: false, modal: true, peek: true, pillLabel: T("回到结算"),
		className: "sheet-over sheet-over-puzzle " + (won ? "win" : "lose"),
		body: h("div", { class: "over" }, h("div", { class: "over-mark", text: won ? T("胜") : T("负") }),
			noted ? h("p", { class: "over-lv", text: T("这道残局试过 {0} 次，解出 {1} 次", noted.tries, noted.solved) }) : null,
			won ? null : h("p", { class: "over-undo" }, undoInfo() ? undoButton("btn btn-ghost btn-sm btn-undo", T("撤回上一步，接着试")) : null,
				h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-act": "pz-answer", onclick: function () { ol.hidden = false; } }, icon("eye"), h("span", { text: T("看走法") }))),
			ol, h("p", { class: "muted small over-branch", text: T("残局不记入战绩，也不点亮颜色。") })),
		buttons: [
			{ label: T("回错题本"), kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go("puzzles"); } },
			{ label: won ? T("再打一次") : T("再试一次"), kind: "primary", grow: true, act: "pz-again", onClick: function (s) { s.close(); App.puzzleOpen(pz.id); } },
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
	els.top.appendChild(h("div", { class: "who" }, h("b", null, T("对手 · "), App.levelChip(snap.level), S.review ? h("i", { class: "rv-tag", text: T("回看") }) : (m.opts.branch ? h("i", { class: "rv-tag rv-tag-br", text: T("接着打") }) : (m.opts.puzzle ? h("i", { class: "rv-tag rv-tag-pz", text: T("残局¦标签") }) : null)), h("i", { class: "who-think", text: T("在想…") })), h("span", { text: snap.deckNames[AI] })));
	els.top.appendChild(h("div", { class: "counts" },
		h("span", { class: "count", title: T("对手手牌"), "data-fx": "oppHand" }, App.cardBack("xs"), String(opp.handCount)),
		h("span", { class: "count", title: T("对手牌库"), "data-fx": "oppDeck" }, h("i", { class: "pile" }), String(opp.deckCount)),
		h("button", { type: "button", class: "count count-btn", title: T("对手弃牌区"), "data-fx": "oppDiscard", onclick: function () { showPile(T("对手的弃牌区"), opp.discard); } }, h("i", { class: "pile pile-d" }), String(opp.discard.length)),
		opp.lost.length ? h("button", { type: "button", class: "count count-btn", onclick: function () { showPile(T("对手的放逐区"), opp.lost); } }, h("i", { class: "pile pile-l" }), String(opp.lost.length)) : null));
	els.top.appendChild(prizes(opp, T("对手的奖赏卡"), "oppPrizes"));

	// (the aids) is an attack that can be used now expected to knock out? 1: yes; 2: if the coin allows; 0: no
	S.ko = 0;
	if (myTurn && aidsOn()) { try { for (const at of m.attackInfo()) if (at.can && at.ko && (!S.ko || at.ko < S.ko)) S.ko = at.ko; } catch (e) { S.ko = 0; } }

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
		els.mid.appendChild(h("button", { type: "button", class: "flags", "data-act": "turn", "aria-label": T("这个回合用过什么"), onclick: showTurn },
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
	if (S.review) els.bar.appendChild(h("div", { class: "bar-btns bar-rv" }));        // (filled by paintReview)
	else els.bar.appendChild(h("div", { class: "bar-btns" },
		h("button", { type: "button", class: "btn btn-ghost btn-sm only-narrow", "aria-label": T("对战记录"), onclick: showLog }, icon("log")),
		undoButton("btn btn-plain btn-sm btn-undo"),
		h("button", { type: "button", class: "btn btn-sm " + (canAttack ? "btn-attack" : "btn-plain") + (S.ko ? " has-ko" + (S.ko === 2 ? " maybe" : "") : ""), "data-act": "attacks", title: S.ko ? (S.ko === 2 ? T("招式（硬币对了就能击倒）") : T("招式（预计能击倒）")) : null,
			disabled: myTurn && me.active ? null : true, onclick: function () { if (S.snap.players[HUMAN].active) showSlot(S.snap.players[HUMAN].active, true); } }, T("招式")),
		// (ending the turn is the quiet one of the two while an attack can still be used, and the one to press when none can)
		h("button", { type: "button", class: "btn btn-sm btn-end" + (canAttack ? " quiet" : ""), "aria-label": T("结束回合"), disabled: myTurn ? null : true, onclick: endTurn }, h("span", null, T.nodes("结束{0}¦结束回合按钮", h("span", { class: "end-long", text: T("回合¦结束回合按钮里窄屏不显示的后半") }))))));
	if (S.review) paintReview(); else if (m.opts.puzzle) paintPuzzle();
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
// ------------------------------------------------------------------ aids (2.0.0)
// What helps to see what a turn offers: which attack is expected to knock out the Pokémon it would hit, what
// Energy an attack still lacks, what the turn has already been used for. On unless switched off in the settings.
function aidsOn() { return core.prefs().aids !== false; }
const LACK_ORDER = "GRWLPFDMNYC";
// { R: 1, C: 2 } as the symbols of a cost, the typed ones first
function lackCost(lack) {
	let s = "";
	for (const k of Object.keys(lack || {}).sort(function (a, b) { return LACK_ORDER.indexOf(a) - LACK_ORDER.indexOf(b); })) s += k.repeat(lack[k]);
	return s;
}
// "still lacks ..." under an attack; with `ready`, an attack that lacks nothing says so
function lackLine(lack, ready) {
	if (!lack) return null;
	const s = lackCost(lack);
	if (!s) return ready ? h("p", { class: "act-lack ok" }, icon("check"), h("span", { text: T("能量够了") })) : null;
	return h("p", { class: "act-lack", "data-lack": s }, h("span", { text: T("还差") }), App.cost(s, "sm"));
}
function koTag(ko) { return ko ? h("span", { class: "tag tag-ko" + (ko === 2 ? " maybe" : ""), text: ko === 2 ? T("硬币对了就击倒") : T("预计击倒") }) : null; }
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
	const stad = snap.stadium;
	const side = h("div", { class: "b-aside" + (isOpp && stad ? " has-stadium" : "") });
	if (isOpp) {
		side.appendChild(h("span", { class: "zone-label", text: T("竞技场") }));
		if (stad) {
			const b = h("button", { type: "button", class: "stadium", "data-fx": "stadium", onclick: function () { showStadium(stad); } }, App.cardEl(stad, { size: "b", key: "board" }));
			b.addEventListener("mouseenter", function () { inspect(stad); });
			if (S.legal.some((a) => a.kind === "use_stadium_effect")) b.classList.add("can-use");
			side.appendChild(b);
		} else side.appendChild(h("span", { class: "slot slot-b slot-empty", "data-fx": "stadium" }));
	}
	const pad = h("div", { class: "b-aside b-aside-pad" });
	// (the aids) an attack the player can use now is expected to knock out the opponent's Active Pokémon: said beside
	// it, where the table is empty (on the card it would cover the name or the HP); a tap opens the attacks
	if (isOpp && S.ko && p.active) {
		pad.appendChild(h("button", { type: "button", class: "ko-note" + (S.ko === 2 ? " maybe" : ""), "data-act": "ko-note", title: S.ko === 2 ? T("招式（硬币对了就能击倒）") : T("招式（预计能击倒）"),
			onclick: function () { const a = S.snap && S.snap.players[HUMAN].active; if (a) showSlot(a, true); } }, S.ko === 2 ? T("可击倒？") : T("可击倒")));
	}
	box.appendChild(pad);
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
	fanHand();
}
const ACT_HINT = { attach_energy: T("点一只自己的宝可梦，把能量附着上去"), attach_tool: T("点一只自己的宝可梦，把道具装上去"), evolve: T("点要进化的那只宝可梦") };
function paintSel(myTurn) {
	const els = S.els, bar = els.selbar, m = S.match;
	clear(bar);
	if (!S.sel || S.review) { bar.hidden = true; return; }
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
	box.appendChild(h("div", { class: "inspect-card" }, App.cardEl(view, { size: "l", key: "look" })));      // (2.1.0: the card itself, then its words)
	box.appendChild(App.cardText(view.uid));
}

// ------------------------------------------------------------------ the player's moves
function tapHand(cv) {
	inspect(cv);
	if (S.review) { App.showCard(cv); return; }                            // a recording: cards are only looked at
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
	if (!m || S.undoing || S.review) return;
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
	if (!m || S.undoing || S.review || !m.lastStep) return null;               // (a recording is gone through with its own buttons)
	let info = null;
	try { info = m.error ? (m.journal.length ? { cut: m.journal.length, kind: "error", name: "" } : null) : m.lastStep(); } catch (e) { info = null; }
	if (!info) return null;
	// the lesson: only what the player did after the coach let go, and not once it is over
	if (isTutor(m)) { const st = App.tutor.status(); if (m.over || st.guided || st.freeAt == null || info.cut < st.freeAt) return null; }
	// a position played again: not back beyond the moment it begins at
	if (m.opts.puzzle && info.cut < m.opts.puzzle.cut) return null;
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
	if (!m || S.undoing || S.review) return;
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
		if (ended && ended.rec) {
			core.takeBackRecord(ended.rec, ended.mark);
			// (its recording too - once it has been written, so that it is not written after it was dropped)
			if (ended.rec.rid) { const rid = ended.rec.rid; (ended.saving || Promise.resolve()).then(function () { return core.recDrop(rid); }).catch(function () { /* nothing to be done */ }); }
		}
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
	if (S.review) { reviewMenu(); return; }
	const m = S.match, lesson = isTutor(m);
	const s = App.sheet({ title: lesson ? T("新手教学") : T("对局"), sub: T("{0}  对  {1}", App.deckName(m.opts.playerDeck), App.deckName(m.opts.aiDeck)), body: h("div", { class: "menu" },
		(function () {
			const info = undoInfo();
			return h("button", { type: "button", class: "btn btn-plain", "data-act": "undo", disabled: info ? null : true, onclick: function () { s.close(); undo(); } }, icon("undo"),
				info ? T("撤回上一步（{0}）", undoLabel(info)) : (lesson && m.journal.length ? T("撤回上一步（教练带着走的这一段不能撤）") : T("撤回上一步（还没有可以撤的）")));
		})(),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); showLog(); } }, icon("log"), T("对战记录")),
		!lesson ? h("button", { type: "button", class: "btn btn-plain", "data-act": "turn", onclick: function () { s.close(); showTurn(); } }, icon("target"), T("这个回合用过什么、还能做什么")) : null,
		App.rules ? h("button", { type: "button", class: "btn btn-plain", "data-act": "rules", onclick: function () { s.close(); App.rules(); } }, icon("book"), T("规则速查")) : null,
		m.opts.puzzle ? null : h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); App.go(""); } }, icon("home"), lesson ? T("暂时离开（教学进度会留着）") : T("暂时离开（可以回来接着打）")),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () {
			const p = core.prefs(); core.setPrefs({ images: !p.images }); App.dropImages(); s.close(); repaint(); App.toast(p.images ? T("已关掉卡图") : T("已打开卡图"));
		} }, icon("eye"), core.prefs().images ? T("关掉卡图（只看文字）") : T("打开卡图")),
		App.matPicker ? h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); App.matPicker({ deck: m.opts.playerDeck }); } }, icon("image"), T("换牌桌背景")) : null,
		App.lookPicker ? h("button", { type: "button", class: "btn btn-plain", "data-act": "look", onclick: function () { s.close(); App.lookPicker(); } }, icon("drop"), T("换配色")) : null,
		App.coin ? h("button", { type: "button", class: "btn btn-plain", "data-act": "coin", onclick: function () { s.close(); App.coin.picker(); } }, icon("dice"), T("换硬币")) : null,
		lesson ? h("button", { type: "button", class: "btn btn-danger", "data-act": "quit-lesson", onclick: function () { s.close(); App.tutor.quit(); } }, icon("flag"), T("退出教学"))
			: m.opts.puzzle ? h("button", { type: "button", class: "btn btn-danger", "data-act": "quit-puzzle", onclick: function () { s.close(); endMatch(); App.go("puzzles"); } }, icon("close"), T("不做了，回错题本"))
			: h("button", { type: "button", class: "btn btn-danger", onclick: function () {
				s.close();
				App.confirm(T("认输并结束这一局？会记为一场失败。"), T("认输"), true).then(function (ok) { if (!ok || S.match !== m) return; m.conceded = true; m.concede(); drive(); });
			} }, icon("flag"), T("认输"))) });
}

// What the turn has been used for (the three marks beside the turn in the middle strip say it in one word each),
// and - in the coach's words (tutor.js) - what can be done right now.
function showTurn() {
	const m = S.match, snap = S.snap;
	if (!m || !snap) return;
	const f = snap.flags, noSup = snap.turn === 1 && snap.first === HUMAN;
	const rows = h("div", { class: "turn-rows" });
	const row = function (id, label, used, done, open) {
		rows.appendChild(h("div", { class: "turn-row" + (used ? " used" : ""), "data-turn": id }, h("i", { class: "turn-mark" }, used ? icon("check") : null), h("b", { text: label }), h("span", { text: used ? done : open })));
	};
	row("energy", T("能量"), f.energy, T("这个回合已经贴过了"), T("还可以从手牌贴 1 张"));
	row("supporter", T("支援者"), f.supporter, T("这个回合已经用过了"), noSup ? T("先攻的第一个回合不能用") : T("还可以用 1 张"));
	row("stadium", T("竞技场"), f.stadium, T("这个回合已经放过了"), T("还可以放 1 张"));
	row("retreat", T("撤退¦动作"), f.retreat, T("这个回合已经撤退过了"), T("还可以撤退 1 次"));
	let adv = null;
	try { adv = App.tutor && App.tutor.advice ? App.tutor.advice(m, S.pend || m.pending()) : null; } catch (e) { adv = null; }
	let list = null;
	if (adv && adv.lines.length) {
		list = h("ul", { class: "advice" });
		// (the rows above have said what was used up)
		for (const ln of adv.lines) if (!(ln.done && (ln.k === "energy" || ln.k === "supporter"))) list.appendChild(h("li", { class: "advice-" + ln.k + (ln.done ? " done" : ""), text: ln.t }));
	}
	App.sheet({ title: T("这个回合"), sub: snap.phase === "SETUP" ? T("准备阶段") : T("第 {0} 回合 · {1}", snap.turn, snap.current === HUMAN ? T("你的回合") : T("对手的回合")), className: "sheet-turn sheet-advice",
		body: [rows, list && list.firstChild ? h("h3", { class: "sec-title", text: T("现在可以做的") }) : null, list && list.firstChild ? list : null],
		buttons: [App.rules ? { label: T("规则速查"), kind: "plain", onClick: function (s) { s.close(); App.rules(); } } : null, { label: T("知道了"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }].filter(Boolean) });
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
	const a = S.review ? null : S.legal.find((x) => x.kind === "use_stadium_effect");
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
	const legal = S.review ? [] : S.legal;                                 // (a recording: what could be done is shown, nothing can be)
	if (mine) {
		for (const ab of m.abilityInfo(sv.ref)) {
			const a = legal.find((x) => x.kind === "use_ability" && x.slotKey === sv.key && x.abilityIndex === ab.index);
			acts.appendChild(h("div", { class: "act" + (a ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, ab.rule ? h("span", { class: "tag", text: T("卡牌规则") }) : h("span", { class: "tag tag-ab", text: T("特性") }), h("b", { text: ab.name }), ab.source ? h("small", { text: T("来自 {0}", ab.source) }) : null), ab.source && ab.text ? h("p", { class: "act-text", text: ab.text }) : null, !a && myTurn && ab.reason ? h("p", { class: "act-why", text: zh(ab.reason) }) : null),
				a ? h("button", { type: "button", class: "btn btn-primary btn-sm", "data-act": "ability:" + ab.index, onclick: function () { run(a); } }, T("使用")) : null));
		}
		if (sv.isActive) {
			const aids = aidsOn();
			for (const at of m.attackInfo()) {
				const a = legal.find((x) => at.granted ? (x.kind === "granted_attack" && x.name === at.name) : (x.kind === "attack" && x.attackIndex === at.index));
				const dmg = at.preview != null && at.preview > 0 && String(at.preview) !== String(at.damage).replace(/[^0-9]/g, "") ? T("{0} → 现在约 {1}", at.damage, at.preview) : at.damage;
				// (the aids) what the Energy still lacks takes the place of the engine's "not enough Energy"; the mark of an
				// attack that is expected to knock out
				const lack = aids ? lackLine(at.lack) : null;
				acts.appendChild(h("div", { class: "act act-atk" + (a || (S.review && at.can) ? "" : " off") },
					h("div", { class: "act-main" },
						h("div", { class: "act-head" }, App.cost(at.cost), h("b", { text: at.name }), h("span", { class: "act-dmg", text: dmg || "" }), aids && myTurn ? koTag(at.ko) : null),
						at.granted && at.text ? h("p", { class: "act-text", text: at.text }) : null,
						!a && myTurn && !at.can && at.reason && !(lack && at.lowEnergy) ? h("p", { class: "act-why", text: zh(at.reason) }) : null,
						lack),
					a ? h("button", { type: "button", class: "btn btn-attack btn-sm", "data-act": at.granted ? "granted" : "attack:" + at.index, onclick: function () { run(a); } }, T("使用招式")) : null));
			}
			const r = legal.find((x) => x.kind === "retreat");
			const why = myTurn && !r && !S.review ? m.retreatWhyNot() : "";
			acts.appendChild(h("div", { class: "act" + (r ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, h("b", { text: T("撤退¦动作") }), sv.retreat ? App.cost("C".repeat(Math.min(sv.retreat, 6)), "sm") : h("small", { text: T("不需要能量") })), why ? h("p", { class: "act-why", text: zh(why) }) : null),
				r ? h("button", { type: "button", class: "btn btn-plain btn-sm", "data-act": "retreat", onclick: function () { run(r); } }, T("撤退¦动作")) : null));
		}
	}
	// (the aids) a Pokémon that is not the player's Active one - on the Bench, or the opponent's: which of its attacks
	// the Energy on it is enough for (what is attached lies open on the table for both players)
	if (!(mine && sv.isActive) && aidsOn()) {
		let list = [];
		try { list = m.attacksOf(sv.ref); } catch (e) { list = []; }
		for (const at of list) {
			acts.appendChild(h("div", { class: "act act-atk act-ready" },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, App.cost(at.cost), h("b", { text: at.name }), h("span", { class: "act-dmg", text: at.damage || "" })), lackLine(at.lack, true))));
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
// ------------------------------------------------------------------ prompts: equal cards on one another (2.0.0)
// A search through a deck shows the same card four times over. The tiles of a choice that stand for the same card
// are laid on one another: one tile with the number of copies on it. Cards count as the same when they are the
// same card in the same printing under the same words - and, for cards attached to Pokémon, on the same Pokémon.
// Off while the coach of the lesson leads (it points at tiles by their place), for choices that are lists
// (Pokémon in play, options in words), and when switched off in the settings.
function stackOn() { return core.prefs().stack !== false && !(S.pv && S.pv.led); }
// which card type a tile is filed under when a choice can be narrowed ("" for what is not a card)
function kindOf(e) {
	const c = e.t === "card" && e.card && e.card.uid ? core.card(e.card.uid) : null;
	const t = c ? String(c.card_type) : "";
	return t === "Pokemon" ? "p" : (t === "Item" ? "i" : (t === "Supporter" ? "s" : (t === "Tool" ? "t" : (t === "Stadium" ? "d" : (t.indexOf("Energy") >= 0 ? "e" : "")))));
}
// entries -> piles [{ e: the entry that stands for the pile, list: [index of each copy], n }], in the order the
// first copy of each lies in; `can`: only entries that can be chosen are laid on one another with others
function pilesOf(entries, on, viewOnly) {
	const out = [], by = new Map();
	entries.forEach(function (e, i) {
		const idx = e.index === undefined ? i : e.index;
		const same = on && e.t === "card" && e.card && e.card.uid && (viewOnly || idx >= 0);
		const key = same ? [e.card.uid, e.card.print ? e.card.print.join("/") : "", e.label || "", e.on || ""].join("|") : null;
		let pile = key === null ? null : by.get(key);
		if (!pile) { pile = { e: e, list: [], n: 0 }; out.push(pile); if (key !== null) by.set(key, pile); }
		pile.list.push(idx); pile.n++;
	});
	return out;
}
// a grid the player picks from; returns { el, picked: Set(index), paint, cells: [{ cell, kind, n }] }
// `picked` holds the places of the chosen cards whether they lie on one another or not: a tap on a pile takes one
// more of it (the first that is not taken yet), a tap on a pile that is taken whole puts all of it back, and the
// "−" in the corner one card.
function picker(entries, o) {
	const picked = new Set();
	const el = h("div", { class: "pick-grid" + (o.list ? " pick-list" : "") });
	const tiles = [], cells = [], cellAt = new Map();          // cellAt: the place of a card -> the cell its tile is in
	const piles = pilesOf(entries, !o.list && !o.locked && stackOn(), false);
	const taken = function (pile) { let k = 0; for (const i of pile.list) if (picked.has(i)) k++; return k; };
	piles.forEach(function (pile) {
		const e = pile.e, idx = pile.list[0], n = pile.n;
		const disabled = idx < 0 || o.locked;
		const b = h("button", { type: "button", class: tileClass(e) + (idx < 0 ? " off" : "") + (n > 1 ? " pick-pile" : ""), "data-pick": String(idx), "data-picks": n > 1 ? pile.list.join(",") : null, disabled: disabled && !o.viewDisabled ? true : null }, entryTile(e));
		if (idx < 0 && !o.locked) b.appendChild(h("span", { class: "pick-badge", text: T("不可选") }));
		// (the number of copies; once some are taken: how many of how many)
		let got = null, less = null;
		if (n > 1) { got = h("span", { class: "pick-n", text: "×" + n, "aria-label": T("共 {0} 张", n) }); b.appendChild(got); }
		b.addEventListener("click", function () {
			if (disabled) { lookAt(b, e); return; }
			const k = taken(pile);
			if (o.max === 1) { picked.clear(); if (!k) picked.add(idx); }
			else if (k >= n) { for (const i of pile.list) picked.delete(i); }
			else {
				if (picked.size >= o.max) { App.toast(T("最多选 {0} 个", o.max), 1500); return; }
				picked.add(pile.list.find(function (i) { return !picked.has(i); }));
			}
			paintTiles();
			if (o.onChange) o.onChange();
			if (o.instant && picked.size === 1) o.instant(Array.from(picked)[0]);
		});
		// (an option in words that comes with a card is not that card: its sheet only shows it)
		const cell = cellOf(b, e, disabled || e.t === "text" ? null : function () {
			const k = taken(pile);
			if (n === 1 || o.max === 1) return pickVerb(e, k > 0);
			return k >= n ? { text: T("这 {0} 张都不选了", n), kind: "plain" } : { text: T("再选一张（已选 {0} / {1}）", k, n), kind: "primary" };
		});
		if (n > 1 && !disabled && o.max !== 1) {
			less = h("button", { type: "button", class: "pick-less", "aria-label": T("少选一张"), title: T("少选一张"), hidden: true }, icon("minus"));
			less.addEventListener("click", function () {
				const mine = pile.list.filter(function (i) { return picked.has(i); });
				if (!mine.length) return;
				picked.delete(mine[mine.length - 1]);
				paintTiles();
				if (o.onChange) o.onChange();
			});
			cell.appendChild(less);
		}
		const kind = kindOf(e);
		if (kind) cell.dataset.kind = kind;
		tiles.push({ tile: b, pile: pile, got: got, less: less, cell: cell });
		cells.push({ cell: cell, kind: kind, n: n });
		for (const i of pile.list) if (i >= 0 && !cellAt.has(i)) cellAt.set(i, cell);
		el.appendChild(cell);
	});
	function paintTiles() {
		for (const t of tiles) {
			const k = taken(t.pile), n = t.pile.n, on = k > 0 && (k >= n || o.max === 1);
			t.tile.classList.toggle("on", on);
			t.tile.classList.toggle("part", k > 0 && !on);
			if (t.got) { const some = k > 0 && o.max !== 1; t.got.textContent = some ? k + " / " + n : "×" + n; t.got.setAttribute("aria-label", some ? T("已选 {0}，共 {1} 张", k, n) : T("共 {0} 张", n)); }
			if (t.less) { t.less.hidden = !(k > 0); t.cell.classList.toggle("has-less", k > 0); }
		}
	}
	return { el: el, picked: picked, paint: paintTiles, cells: cells, cellAt: cellAt };
}
// A choice among many cards can be narrowed to one type of card: a row of chips over the grid, each with the number
// of cards it stands for. Only with more than eight tiles of at least two types. What is narrowed away is only
// out of sight: a card that was chosen stays chosen. Returns { el, add(cells) } or null.
const KIND_CHIPS = [["p", T("宝可梦")], ["i", T("物品")], ["s", T("支援者")], ["t", T("道具¦筛选")], ["d", T("竞技场")], ["e", T("能量")]];
function kindFilter(cells) {
	const count = {};
	let total = 0;
	for (const c of cells) { total += c.n; if (c.kind) count[c.kind] = (count[c.kind] || 0) + c.n; }
	const kinds = KIND_CHIPS.filter(function (k) { return count[k[0]]; });
	if (cells.length <= 8 || kinds.length < 2) return null;
	const all = cells.slice(), chips = [];
	let cur = "";
	const el = h("div", { class: "pick-filter", role: "group", "aria-label": T("按类别筛") });
	const apply = function () {
		for (const c of all) c.cell.hidden = !!cur && c.kind !== cur;
		for (const ch of chips) { ch[0].classList.toggle("on", ch[1] === cur); ch[0].setAttribute("aria-pressed", ch[1] === cur ? "true" : "false"); }
	};
	const chip = function (k, label, n) {
		const b = h("button", { type: "button", class: "chip pick-kind", "data-kind": k || "all", onclick: function () { cur = cur === k ? "" : k; apply(); } }, label, h("small", { text: String(n) }));
		chips.push([b, k]);
		el.appendChild(b);
	};
	chip("", T("全部"), total);
	for (const k of kinds) chip(k[0], k[1], count[k[0]]);
	apply();
	return { el: el, add: function (more) { for (const c of more) all.push(c); apply(); } };
}
function countLabel(n, min, max) { return min === max ? T("已选 {0} / {1}", n, max) : T("已选 {0}（{1} 到 {2} 个）", n, min, max); }

const PROMPTS = {
	starting_player_choice: function (p) {
		// (2.1.0: with the coin that is chosen, as it fell - heads)
		const words = h("p", { class: "confirm-text", text: T("选择先攻还是后攻。先攻的第一个回合不能使用招式和支援者。") });
		const coin = App.coin ? h("button", { type: "button", class: "toss-coin", "data-act": "coin-view", "aria-label": T("正面，点一下拿起来看"), onclick: function () { App.coin.view(); } }, App.coin.face("head", 0)) : null;
		return { title: T("硬币是你赢了"), body: coin ? h("div", { class: "toss" }, coin, words) : words, buttons: function () {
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
		// many cards of several types (a search through the deck): chips that narrow the grid to one type
		const narrow = !(p.groups && p.groups.length) && stackOn() ? kindFilter(pk.cells) : null;
		let body = pk.el;
		if (p.groups && p.groups.length) {
			// cards attached to Pokémon: show which Pokémon each belongs to
			body = h("div", null);
			const used = new Set();
			const tiles = Array.from(pk.el.children);
			for (const g of p.groups) {
				const box = h("div", { class: "pick-grid" });
				// (a tile may stand for several equal cards on the same Pokémon: it goes where the first of them belongs)
				for (const i of g.indices) { const cell = pk.cellAt.get(i); if (cell && !used.has(cell)) { used.add(cell); box.appendChild(cell); } }
				if (box.firstChild) { body.appendChild(h("h3", { class: "sec-title", text: g.slot ? T("{0} · {1}", where(g.slot), g.slot.top.name) : T("场上") })); body.appendChild(box); }
			}
			const others = h("div", { class: "pick-grid" });
			tiles.forEach(function (t) { if (!used.has(t)) others.appendChild(t); });
			if (others.firstChild) body.appendChild(others);
		}
		const parts = [headEl];
		if (interactive && !shown.length) parts.push(h("p", { class: "muted", text: T("这次没有可以选的卡。") }));
		if (narrow) parts.push(narrow.el);
		parts.push(body);
		if (rest.length) {
			// the rest of the zone you are looking through (e.g. the whole deck during a search); built only when opened
			const det = h("details", { class: "rest" }, h("summary", { text: T("看其余的 {0} 张（这次不能选）", rest.length) }));
			det.addEventListener("toggle", function () {
				if (!det.open || det.dataset.built) return;
				det.dataset.built = "1";
				const grid = h("div", { class: "pick-grid" });
				const cells = [];
				// (equal cards on one another here too: these are only looked at)
				for (const pile of pilesOf(rest, stackOn(), true)) {
					const e = pile.e;
					const b = h("button", { type: "button", class: tileClass(e) + " off" + (pile.n > 1 ? " pick-pile" : "") }, entryTile(e));
					if (pile.n > 1) b.appendChild(h("span", { class: "pick-n", text: "×" + pile.n, "aria-label": T("共 {0} 张", pile.n) }));
					b.addEventListener("click", function () { lookAt(b, e); });
					const cell = cellOf(b, e, null), kind = kindOf(e);
					if (kind) cell.dataset.kind = kind;
					cells.push({ cell: cell, kind: kind, n: pile.n });
					grid.appendChild(cell);
				}
				if (narrow) narrow.add(cells);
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
