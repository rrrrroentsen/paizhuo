// 牌桌 · battle: the table, the player's moves, every kind of prompt, the opponent's pacing.
(function () {
"use strict";
const App = window.App;
const h = App.h, icon = App.icon, clear = App.clear;
let core = null;
const HUMAN = 0, AI = 1;
const S = { match: null, sel: null, target: null, prompt: null, promptSheet: null, aiTimer: 0, stall: 0, logSeen: 0, legal: [], els: null, handIds: null, fresh: new Set(), overShown: false, lastTurnToast: -1, spot: 0, mounted: false };

App.initBattle = function (c) { core = c; };
App.battleActive = function () { return !!S.match; };
App.savedMatch = function () {
	if (S.match && !S.match.over) return { playerDeck: Number(S.match.opts.playerDeck), aiDeck: Number(S.match.opts.aiDeck), live: true };
	return core.loadCurrent();
};
App.dropSavedMatch = function () { endMatch(); core.dropCurrent(); };
App.battleLeave = function () { S.mounted = false; stopAI(); closePrompt(); S.els = null; };

function endMatch() {
	stopAI(); closePrompt();
	if (S.match) { try { S.match.dispose(); } catch (e) { /* ignore */ } }
	S.match = null; S.sel = null; S.target = null; S.legal = []; S.handIds = null; S.fresh = new Set(); S.overShown = false; S.logSeen = 0; S.logPainted = 0; S.stall = 0; S.lastTurnToast = -1;
	App.dropImages();
}
function attach(m) {
	S.match = m;
	m.on(function (ev) {
		if (ev.type === "log" && ev.rec.kind === "coin" && S.mounted && !m.replaying) App.toast("投硬币：" + (ev.rec.coin ? "正面" : "反面"), 1500, ev.rec.coin ? "good" : "plain");
	});
}
function playable(id) {
	const d = core.listDecks().find((x) => x.id === Number(id));
	if (!d) return "找不到卡组";
	if (d.total !== 60) return "「" + d.name + "」不是 60 张";
	const probs = core.validateDeck(core.deckJson(id));
	return probs.length ? "「" + d.name + "」：" + probs[0] : "";
}
App.startMatch = function (o) {
	let ai = Number(o.aiDeck);
	if (!ai) {
		const pool = core.listDecks().filter((d) => d.total === 60 && d.id !== Number(o.playerDeck));
		ai = pool[Math.floor(Math.random() * pool.length)].id;
	}
	const bad = playable(o.playerDeck) || playable(ai);
	if (bad) { App.toast(bad + "，不能开局", 3200, "bad"); return; }
	endMatch();
	const m = new core.Match({ playerDeck: Number(o.playerDeck), aiDeck: ai, first: o.first || "coin", seed: o.seed == null ? null : o.seed, level: core.levelOf(o.level == null ? core.prefs().level : o.level) });
	try { m.start(); } catch (e) { App.toast("开局失败：" + (e && e.message ? e.message : e), 3500, "bad"); return; }
	attach(m);
	core.saveCurrent(m);
	App.go("battle");
};
App.resumeMatch = function () {
	if (S.match && !S.match.over) { App.go("battle"); return; }
	const c = core.loadCurrent();
	if (!c) { App.toast("没有可以继续的对局"); App.render(); return; }
	const t = App.toast("正在恢复对局…", 20000);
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
			if (!r.complete) App.toast("只恢复到了第 " + r.applied + " 步操作，从这里接着打", 3500);
			App.go("battle");
		} catch (e) { t.remove(); core.dropCurrent(); App.toast("这局恢复不了，已放弃", 3000, "bad"); App.render(); }
	}, 60);
};

// ------------------------------------------------------------------ view
App.views.battle = function () {
	const m = S.match;
	const els = {};
	const main = h("main", { class: "battle" });
	els.log = h("div", { class: "log" });
	main.appendChild(h("aside", { class: "b-side b-side-l" }, h("h2", { text: "对战记录" }), els.log));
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
	board.appendChild(els.top); board.appendChild(els.oppBench); board.appendChild(els.oppActive); board.appendChild(els.mid);
	board.appendChild(els.myActive); board.appendChild(els.myBench); board.appendChild(els.bar);
	els.handwrap = h("div", { class: "b-handwrap" }, els.selbar, els.hand);
	board.appendChild(els.handwrap);
	board.appendChild(els.spot);
	els.board = board;
	main.appendChild(board);
	els.inspect = h("div", { class: "inspect" }, h("p", { class: "muted", text: "把鼠标移到卡上，或点一张卡，这里会显示它的文字。" }));
	main.appendChild(h("aside", { class: "b-side b-side-r" }, h("h2", { text: "卡牌" }), els.inspect));
	main.appendChild(h("div", { class: "rotate-note" }, h("b", { text: "请把手机竖过来" }), h("span", { text: "横着拿屏幕太矮，摆不下牌桌。" })));
	S.els = els; S.mounted = true; S.prompt = null; S.promptSheet = null; S.logPainted = 0; S.handIds = null;
	S.logSeen = Math.min(S.logSeen, m.log.length);
	setTimeout(function () { layout(); drive(); }, 0);
	return main;
};
// Card sizes on the table are computed here and handed to the stylesheet as pixel values, so the table fits any
// screen exactly and does not depend on how a browser resolves percentage heights.
const RATIO = 63 / 88;
function layout() {
	const els = S.els;
	if (!els || !els.board) return;
	const H = els.board.clientHeight, W = els.board.clientWidth;
	if (!H || !W) return;
	const fixed = els.top.offsetHeight + els.mid.offsetHeight + els.bar.offsetHeight;
	const safeB = parseFloat(getComputedStyle(els.handwrap).paddingBottom) || 0;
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
	const st = els.board.style;
	st.setProperty("--ha", Math.floor(ha) + "px");
	st.setProperty("--hb", Math.floor(hb) + "px");
	st.setProperty("--hh", Math.floor(hh) + "px");
	st.setProperty("--fa", Math.max(8, Math.min(18, ha * RATIO * 0.105)).toFixed(1) + "px");
	st.setProperty("--fb", Math.max(8, Math.min(13, hb * RATIO * 0.15)).toFixed(1) + "px");
	st.setProperty("--fh", Math.max(8, Math.min(16, hh * RATIO * 0.105)).toFixed(1) + "px");
}
let layoutTimer = 0;
function onResize() { clearTimeout(layoutTimer); layoutTimer = setTimeout(layout, 80); }
window.addEventListener("resize", onResize);
window.addEventListener("orientationchange", onResize);

// ------------------------------------------------------------------ the loop
function stopAI() { if (S.aiTimer) { clearTimeout(S.aiTimer); S.aiTimer = 0; } }
function closePrompt() { if (S.promptSheet && !S.promptSheet.closed) S.promptSheet.close("done"); S.promptSheet = null; S.prompt = null; }
function drive() {
	const m = S.match;
	if (!m || !S.mounted) return;
	let p;
	try { p = m.pending(); } catch (e) { m.error = e; p = { type: "error" }; }
	S.pend = p;
	S.legal = p.type === "main" ? m.legal() : [];
	paint();
	if (m.error) { showBroken(); return; }
	if (p.type === "over") { finish(); return; }
	if (p.type === "prompt") { showPrompt(p.prompt); return; }
	closePrompt();
	if (p.type === "main") {
		const turn = m.gsm.game_state.turn_number;
		if (S.lastTurnToast !== turn) {
			S.lastTurnToast = turn;
			App.toast("轮到你了 · 第 " + turn + " 回合", 1400, "act");
			if (core.prefs().vibrate && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* ignore */ } }
		}
		return;
	}
	scheduleAI();
}
function scheduleAI(fast) {
	if (S.aiTimer || !S.match) return;
	const delay = fast ? 0 : [1050, 620, 200][core.prefs().aiSpeed] || 620;
	S.aiTimer = setTimeout(function () {
		S.aiTimer = 0;
		const m = S.match;
		if (!m || !S.mounted) return;
		const before = m.log.length;
		let ok = false;
		try { ok = m.stepAI(); } catch (e) { m.error = e; }
		if (!ok && !m.error && !m.over) { S.stall++; if (S.stall > 4) { showStuck(); return; } } else S.stall = 0;
		const quiet = m.log.length === before;
		const p = m.error ? { type: "error" } : m.pending();
		if (quiet && p.type === "ai" && !m.error) { S.pend = p; scheduleAI(true); return; }       // nothing visible happened: don't make the player wait
		drive();
	}, delay);
}
function showStuck() {
	const m = S.match;
	App.sheet({ title: "对手卡住了", closable: false, modal: true, body: h("p", { class: "confirm-text", text: "电脑对手在这一步没法继续。可以强制结束它的回合接着打，或者直接结束这一局（不记入战绩）。" }),
		buttons: [
			{ label: "结束这一局", kind: "plain", onClick: function (s) { s.close(); App.dropSavedMatch(); App.go(""); } },
			{ label: "强制结束对手回合", kind: "primary", grow: true, onClick: function (s) {
				s.close(); S.stall = 0;
				try { m.bridge._reset_effect_interaction(); m.clearPrompt(); m.gsm.end_turn(AI); } catch (e) { m.error = e; }
				drive();
			} },
		] });
}
function showBroken() {
	const m = S.match;
	const msg = String(m.error && m.error.message ? m.error.message : m.error || "");
	stopAI(); closePrompt();
	App.sheet({ title: "这一局出错了", closable: false, modal: true, body: [h("p", { class: "confirm-text", text: "规则引擎在处理这一步时出了错，这一局没法继续，不会记入战绩。" }), h("p", { class: "muted small mono", text: msg.slice(0, 300) })],
		buttons: [{ label: "回首页", kind: "primary", grow: true, onClick: function (s) { s.close(); App.dropSavedMatch(); App.go(""); } }] });
}
function finish() {
	const m = S.match;
	stopAI(); closePrompt();
	if (S.overShown) return;
	S.overShown = true;
	const res = m.result();
	const st = m.gsm.game_state;
	const level = m.level;
	const before = core.progress(m.opts.playerDeck);
	if (!m.conceded || st.turn_number > 0) {
		core.addRecord({ t: Date.now(), me: Number(m.opts.playerDeck), ai: Number(m.opts.aiDeck), meName: App.deckName(m.opts.playerDeck), aiName: App.deckName(m.opts.aiDeck), win: res.win, turns: res.turns, reason: App.zhResult(res.win, res.reason), first: st.first_player_index === HUMAN, level: level });
	}
	core.dropCurrent();
	const lit = res.win && before.wins[level - 1] === 0 && core.progress(m.opts.playerDeck).wins[level - 1] > 0;      // this win lit a colour
	const opts = { playerDeck: Number(m.opts.playerDeck), aiDeck: Number(m.opts.aiDeck), first: m.opts.first, level: level };
	const seed = m.seed;
	const L = App.levelInfo(level);
	App.sheet({ title: res.win ? "你赢了" : "这局输了", sub: App.zhResult(res.win, res.reason) + " · 共 " + res.turns + " 回合", closable: false, modal: true, peek: true, pillLabel: "回到结算", className: "sheet-over " + (res.win ? "win" : "lose"),
		body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? "胜" : "负" }), h("p", { text: App.deckName(opts.playerDeck) + "  对  " + App.deckName(opts.aiDeck) }),
			h("p", { class: "over-lv" }, "对手水平 ", App.levelChip(level, L.name + " · " + L.word)),
			lit ? h("p", { class: "over-lit lv" + level }, "「" + App.deckName(opts.playerDeck) + "」点亮了", App.levelChip(level), "！") : null,
			h("p", { class: "over-marks" }, "这副卡组 ", App.deckMarks(opts.playerDeck))),
		buttons: [
			{ label: "回首页", kind: "plain", onClick: function (s) { s.close(); endMatch(); App.go(""); } },
			{ label: "同样的起手再打", kind: "plain", onClick: function (s) { s.close(); App.startMatch(Object.assign({ seed: seed }, opts)); } },
			{ label: "再来一局", kind: "primary", grow: true, onClick: function (s) { s.close(); App.startMatch(opts); } },
		] });
}
function zh(text) { return App.zhMsg(text); }

// ------------------------------------------------------------------ painting
function paint() {
	const m = S.match, els = S.els;
	if (!m || !els) return;
	const snap = m.snapshot();
	S.snap = snap;
	const me = snap.players[HUMAN], opp = snap.players[AI];
	const myTurn = S.pend && S.pend.type === "main";

	// opponent bar
	clear(els.top);
	els.top.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": "菜单", onclick: openMenu }, icon("menu")));
	els.top.appendChild(h("div", { class: "who" }, h("b", null, "对手 · ", App.levelChip(snap.level)), h("span", { text: snap.deckNames[AI] })));
	els.top.appendChild(h("div", { class: "counts" },
		h("span", { class: "count", title: "对手手牌" }, App.cardBack("xs"), String(opp.handCount)),
		h("span", { class: "count", title: "对手牌库" }, h("i", { class: "pile" }), String(opp.deckCount)),
		h("button", { type: "button", class: "count count-btn", title: "对手弃牌区", onclick: function () { showPile("对手的弃牌区", opp.discard); } }, h("i", { class: "pile pile-d" }), String(opp.discard.length)),
		opp.lost.length ? h("button", { type: "button", class: "count count-btn", onclick: function () { showPile("对手的放逐区", opp.lost); } }, h("i", { class: "pile pile-l" }), String(opp.lost.length)) : null));
	els.top.appendChild(prizes(opp, "对手的奖赏卡"));

	// table
	const targets = S.target ? new Set(S.target.acts.map((a) => a.slotKey)) : null;
	fillBench(els.oppBench, opp, null);
	fillActive(els.oppActive, opp, snap, null, true);
	fillActive(els.myActive, me, snap, targets, false);
	fillBench(els.myBench, me, targets);

	// middle strip
	clear(els.mid);
	const turnText = snap.phase === "SETUP" ? "准备阶段" : "第 " + snap.turn + " 回合 · " + (snap.current === HUMAN ? "你的回合" : "对手的回合");
	els.mid.appendChild(h("span", { class: "turn " + (snap.current === HUMAN ? "mine" : "theirs"), text: turnText }));
	if (snap.current === HUMAN && snap.phase !== "SETUP") {
		els.mid.appendChild(h("span", { class: "flags" },
			h("i", { class: snap.flags.energy ? "used" : "", text: "能量" }), h("i", { class: snap.flags.supporter ? "used" : "", text: "支援者" }), h("i", { class: snap.flags.retreat ? "used" : "", text: "撤退" })));
	}
	const last = m.log.length ? m.log[m.log.length - 1] : null;
	els.mid.appendChild(h("button", { type: "button", class: "lastlog", onclick: showLog }, last ? zh(last.text) : "对战开始"));

	// my bar
	clear(els.bar);
	els.bar.appendChild(prizes(me, "我的奖赏卡"));
	els.bar.appendChild(h("div", { class: "counts" },
		h("span", { class: "count", title: "我的牌库" }, h("i", { class: "pile" }), String(me.deckCount)),
		h("button", { type: "button", class: "count count-btn", title: "我的弃牌区", onclick: function () { showPile("我的弃牌区", me.discard); } }, h("i", { class: "pile pile-d" }), String(me.discard.length)),
		me.lost.length ? h("button", { type: "button", class: "count count-btn", onclick: function () { showPile("我的放逐区", me.lost); } }, h("i", { class: "pile pile-l" }), String(me.lost.length)) : null));
	const canAttack = myTurn && S.legal.some((a) => a.kind === "attack" || a.kind === "granted_attack");
	els.bar.appendChild(h("div", { class: "bar-btns" },
		h("button", { type: "button", class: "btn btn-ghost btn-sm only-narrow", "aria-label": "对战记录", onclick: showLog }, icon("log")),
		h("button", { type: "button", class: "btn btn-sm " + (canAttack ? "btn-attack" : "btn-plain"), disabled: myTurn && me.active ? null : true, onclick: function () { if (S.snap.players[HUMAN].active) showSlot(S.snap.players[HUMAN].active, true); } }, "招式"),
		h("button", { type: "button", class: "btn btn-sm btn-end", disabled: myTurn ? null : true, onclick: endTurn }, "结束回合")));

	paintHand(me, myTurn);
	paintSel(myTurn);
	paintLog();
}
function prizes(p, label) {
	const box = h("div", { class: "prizes", title: label, "aria-label": label + "：还剩 " + p.prizeCount + " 张" });
	for (let i = 0; i < p.prizes.length; i++) box.appendChild(h("i", { class: p.prizes[i] ? "on" : "" }));
	box.appendChild(h("b", { text: String(p.prizeCount) }));
	return box;
}
function energyLetters(sv) {
	return sv.energies.map(function (e) { const c = core.card(e.uid); return c && c.card_type === "Basic Energy" ? (c.energy_provides || "C") : "*"; });
}
function slotEl(sv, big, targets) {
	const isTarget = targets && targets.has(sv.key);
	const el = h("button", { type: "button", class: "slot" + (big ? " slot-a" : " slot-b") + (isTarget ? " can-target" : "") + (targets && !isTarget ? " dim" : "") + (sv.hp <= 0 ? " ko" : ""), onclick: function () { tapSlot(sv); } });
	el.addEventListener("mouseenter", function () { inspect(sv.top); });
	el.appendChild(App.cardEl(sv.top, { size: big ? "a" : "b", key: "board" }));
	const ratio = sv.maxHp > 0 ? Math.max(0, Math.min(1, sv.hp / sv.maxHp)) : 0;
	el.appendChild(h("span", { class: "slot-hp " + (ratio <= 0.34 ? "low" : (ratio <= 0.67 ? "mid" : "ok")) }, h("b", { text: sv.hp + "/" + sv.maxHp }), h("i", { style: { width: Math.round(ratio * 100) + "%" } })));
	const letters = energyLetters(sv);
	if (letters.length) {
		const row = h("span", { class: "slot-en" });
		letters.slice(0, 7).forEach(function (l) { row.appendChild(l === "*" ? h("span", { class: "en en-sp sm", text: "特" }) : App.energy(l, "sm")); });
		if (letters.length > 7) row.appendChild(h("span", { class: "more", text: "+" + (letters.length - 7) }));
		el.appendChild(row);
	}
	const marks = h("span", { class: "slot-marks" });
	if (sv.tools.length) marks.appendChild(h("i", { class: "mk mk-tool", text: "具" }));
	for (const st of sv.status) marks.appendChild(h("i", { class: "mk mk-st mk-" + st, text: App.STATUS_ZH[st] || "?" }));
	if (sv.stack.length > 1) marks.appendChild(h("i", { class: "mk mk-stack", text: String(sv.stack.length) }));
	if (marks.firstChild) el.appendChild(marks);
	return el;
}
function fillBench(box, p, targets) {
	clear(box);
	for (const sv of p.bench) box.appendChild(slotEl(sv, false, targets));
	for (let i = p.bench.length; i < 5; i++) box.appendChild(h("span", { class: "slot slot-b slot-empty" }));
}
function fillActive(box, p, snap, targets, isOpp) {
	clear(box);
	const side = h("div", { class: "b-aside" });
	const stad = snap.stadium;
	if (isOpp) {
		side.appendChild(h("span", { class: "zone-label", text: "竞技场" }));
		if (stad) {
			const b = h("button", { type: "button", class: "stadium", onclick: function () { showStadium(stad); } }, App.cardEl(stad, { size: "b", key: "board" }));
			b.addEventListener("mouseenter", function () { inspect(stad); });
			if (S.legal.some((a) => a.kind === "use_stadium_effect")) b.classList.add("can-use");
			side.appendChild(b);
		} else side.appendChild(h("span", { class: "slot slot-b slot-empty" }));
	}
	box.appendChild(h("div", { class: "b-aside b-aside-pad" }));
	if (p.active) box.appendChild(slotEl(p.active, true, targets));
	else box.appendChild(h("span", { class: "slot slot-a slot-empty" }, h("small", { text: "战斗场" })));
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
	if (!cards.length) els.hand.appendChild(h("p", { class: "muted hand-empty", text: "没有手牌" }));
	const usable = new Set(S.legal.filter((a) => a.cardId != null && a.kind !== "use_stadium_effect").map((a) => a.cardId));
	for (const cv of cards) {
		const b = h("button", { type: "button", class: "hand-card" + (usable.has(cv.id) ? " playable" : "") + (S.sel && S.sel.id === cv.id ? " sel" : "") + (S.fresh.has(cv.id) ? " fresh" : ""), onclick: function () { tapHand(cv); } }, App.cardEl(cv, { size: "h", key: "hand" }));
		b.addEventListener("mouseenter", function () { inspect(cv); });
		els.hand.appendChild(b);
	}
	els.hand.scrollLeft = keepScroll;
	els.hand.dataset.count = String(cards.length);
}
const ACT_HINT = { attach_energy: "点一只自己的宝可梦，把能量附着上去", attach_tool: "点一只自己的宝可梦，把道具装上去", evolve: "点要进化的那只宝可梦" };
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
	if (!myTurn) hint = S.pend && S.pend.type === "prompt" ? "先完成当前的选择" : "现在是对手的回合";
	else if (!acts.length) hint = zh(m.whyNot(cv.ref)) || "这张卡现在用不了";
	else if (S.target) hint = ACT_HINT[S.target.acts[0].kind] || "点目标";
	if (hint) text.appendChild(h("span", { text: hint }));
	bar.appendChild(text);
	for (const a of direct) {
		const label = a.kind === "play_basic_to_bench" ? "放到备战区" : (a.kind === "play_stadium" ? "放出竞技场" : "使用");
		bar.appendChild(h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: function () { doAct(a); } }, label));
	}
	bar.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { App.showCard(cv); } }, "详情"));
	bar.appendChild(h("button", { type: "button", class: "btn-icon", "aria-label": "取消选择", onclick: function () { S.sel = null; S.target = null; paint(); } }, icon("close")));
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
			if (r.player === AI && r.uid && ["play_trainer", "play_stadium", "play_tool", "evolve", "play_pokemon"].indexOf(r.kind) >= 0) { spotlight(r); break; }
		}
		S.logSeen = m.log.length;
	}
}
function logLine(box, r) {
	if (r.kind === "turn_start") box.appendChild(h("div", { class: "log-turn " + (r.player === HUMAN ? "mine" : "theirs"), text: "第 " + r.turn + " 回合 · " + (r.player === HUMAN ? "你" : "对手") }));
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
	if (S.sel && S.sel.id === cv.id) { S.sel = null; S.target = null; paint(); return; }
	S.sel = { id: cv.id, view: cv };
	const withSlot = S.legal.filter((a) => a.cardId === cv.id && a.slot && a.kind !== "use_stadium_effect");
	S.target = withSlot.length ? { acts: withSlot } : null;
	paint();
}
function tapSlot(sv) {
	inspect(sv.top);
	if (S.target) {
		const a = S.target.acts.find((x) => x.slotKey === sv.key);
		if (a) { doAct(a); return; }
		S.sel = null; S.target = null; paint();
		return;
	}
	showSlot(sv, false);
}
function doAct(a) {
	const m = S.match;
	if (!m) return;
	S.sel = null; S.target = null;
	S.fresh.clear();                       // the "new" marks have done their job once the player moves on
	const ok = m.act(a);
	if (!ok && !m.error) {
		const f = m.takeFailure();
		App.toast(f && f.reason ? "没有成功：" + zh(f.reason) : "这一步现在做不了", 2600, "bad");
	} else m.takeFailure();
	core.saveCurrent(m);
	drive();
}
function endTurn() {
	const m = S.match;
	const a = S.legal.find((x) => x.kind === "end_turn");
	if (!a) return;
	const canAttack = S.legal.some((x) => x.kind === "attack" || x.kind === "granted_attack");
	if (canAttack && core.prefs().confirmEnd) {
		App.confirm("这回合还可以使用招式。不攻击，直接结束回合？", "结束回合", false, "结束回合").then(function (ok) { if (ok && S.match === m) doAct(a); });
		return;
	}
	doAct(a);
}
function openMenu() {
	const m = S.match;
	const s = App.sheet({ title: "对局", sub: App.deckName(m.opts.playerDeck) + "  对  " + App.deckName(m.opts.aiDeck), body: h("div", { class: "menu" },
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); showLog(); } }, icon("log"), "对战记录"),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () { s.close(); App.go(""); } }, icon("home"), "暂时离开（可以回来接着打）"),
		h("button", { type: "button", class: "btn btn-plain", onclick: function () {
			const p = core.prefs(); core.setPrefs({ images: !p.images }); App.dropImages(); s.close(); paint(); App.toast(p.images ? "已关掉卡图" : "已打开卡图");
		} }, icon("eye"), core.prefs().images ? "关掉卡图（只看文字）" : "打开卡图"),
		h("button", { type: "button", class: "btn btn-danger", onclick: function () {
			s.close();
			App.confirm("认输并结束这一局？会记为一场失败。", "认输", true).then(function (ok) { if (!ok || S.match !== m) return; m.conceded = true; m.concede(); drive(); });
		} }, icon("flag"), "认输")) });
}

// ------------------------------------------------------------------ looking at things
function showPile(title, cards) {
	const grid = h("div", { class: "card-grid" });
	if (!cards.length) grid.appendChild(h("p", { class: "muted", text: "这里还没有卡。" }));
	for (const cv of cards.slice().reverse()) grid.appendChild(h("button", { type: "button", class: "tile", onclick: function () { App.showCard(cv); } }, App.cardEl(cv, { size: "m", key: "pile" }), h("span", { class: "tile-name", text: cv.name })));
	App.sheet({ title: title, sub: cards.length + " 张 · 最新的在前", className: "sheet-tall", body: grid });
}
function showLog() {
	const m = S.match;
	const box = h("div", { class: "log log-sheet" });
	for (const r of m.log) logLine(box, r);
	const s = App.sheet({ title: "对战记录", className: "sheet-tall", body: box });
	setTimeout(function () { s.body.scrollTop = s.body.scrollHeight; }, 30);
}
function showStadium(stad) {
	const a = S.legal.find((x) => x.kind === "use_stadium_effect");
	const extra = a ? h("div", { class: "btn-row" }, h("button", { type: "button", class: "btn btn-primary", onclick: function () { sheet.close(); doAct(a); } }, "使用竞技场的效果")) : null;
	const sheet = App.showCard(stad, extra);
}
function chipsOf(title, views) {
	if (!views.length) return null;
	const box = h("div", { class: "attached" }, h("span", { class: "attached-label", text: title }));
	for (const v of views) box.appendChild(h("button", { type: "button", class: "chip " + App.typeClass(core.card(v.uid)), onclick: function () { App.showCard(v); } }, v.name));
	return box;
}
function showSlot(sv, focusAttacks) {
	const m = S.match;
	const mine = sv.owner === HUMAN;
	const myTurn = S.pend && S.pend.type === "main";
	const state = h("div", { class: "slot-state" });
	state.appendChild(h("div", { class: "slot-state-hp" }, h("b", { text: "HP " + sv.hp + " / " + sv.maxHp }), sv.damage ? h("span", { text: "已受伤害 " + sv.damage }) : null,
		sv.status.map((st) => h("i", { class: "mk mk-st mk-" + st, text: App.STATUS_FULL[st] || st }))));
	const en = chipsOf("能量", sv.energies); if (en) state.appendChild(en);
	const tl = chipsOf("道具", sv.tools); if (tl) state.appendChild(tl);
	if (sv.stack.length > 1) state.appendChild(chipsOf("进化前", sv.stack.slice(0, -1)));
	const acts = h("div", { class: "slot-acts" });
	let sheet = null;
	const run = function (a) { sheet.close(); doAct(a); };
	if (mine) {
		for (const ab of m.abilityInfo(sv.ref)) {
			const a = S.legal.find((x) => x.kind === "use_ability" && x.slotKey === sv.key && x.abilityIndex === ab.index);
			acts.appendChild(h("div", { class: "act" + (a ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, h("span", { class: "tag tag-ab", text: "特性" }), h("b", { text: ab.name }), ab.source ? h("small", { text: "来自 " + ab.source }) : null), ab.source && ab.text ? h("p", { class: "act-text", text: ab.text }) : null, !a && myTurn && ab.reason ? h("p", { class: "act-why", text: zh(ab.reason) }) : null),
				a ? h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: function () { run(a); } }, "使用") : null));
		}
		if (sv.isActive) {
			for (const at of m.attackInfo()) {
				const a = S.legal.find((x) => at.granted ? (x.kind === "granted_attack" && x.name === at.name) : (x.kind === "attack" && x.attackIndex === at.index));
				const dmg = at.preview != null && at.preview > 0 && String(at.preview) !== String(at.damage).replace(/[^0-9]/g, "") ? at.damage + " → 现在约 " + at.preview : at.damage;
				acts.appendChild(h("div", { class: "act act-atk" + (a ? "" : " off") },
					h("div", { class: "act-main" },
						h("div", { class: "act-head" }, App.cost(at.cost), h("b", { text: at.name }), h("span", { class: "act-dmg", text: dmg || "" })),
						at.granted && at.text ? h("p", { class: "act-text", text: at.text }) : null,
						!a && myTurn && at.reason ? h("p", { class: "act-why", text: zh(at.reason) }) : null),
					a ? h("button", { type: "button", class: "btn btn-attack btn-sm", onclick: function () { run(a); } }, "使用招式") : null));
			}
			const r = S.legal.find((x) => x.kind === "retreat");
			const why = myTurn && !r ? m.retreatWhyNot() : "";
			acts.appendChild(h("div", { class: "act" + (r ? "" : " off") },
				h("div", { class: "act-main" }, h("div", { class: "act-head" }, h("b", { text: "撤退" }), sv.retreat ? App.cost("C".repeat(Math.min(sv.retreat, 6)), "sm") : h("small", { text: "不需要能量" })), why ? h("p", { class: "act-why", text: zh(why) }) : null),
				r ? h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { run(r); } }, "撤退") : null));
		}
	}
	sheet = App.showCard(sv.top, [state, acts.firstChild ? acts : null]);
	if (focusAttacks) setTimeout(function () { const el = sheet.body.querySelector(".act-atk"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" }); }, 60);
}

// ------------------------------------------------------------------ prompts
function answer(p, ans) {
	const m = S.match;
	if (!m) return false;
	const ok = m.answer(p, ans);
	if (!ok) {
		if (m.error) { drive(); return false; }
		App.toast("这样选不行，再看一下要求", 2200, "bad");
		return false;
	}
	closePrompt();
	const f = m.takeFailure();
	if (f) App.toast("这次没有生效" + (f.reason ? "：" + zh(f.reason) : ""), 3000, "bad");
	core.saveCurrent(m);
	drive();
	return true;
}
function where(sv) { return (sv.owner === HUMAN ? "我方" : "对手") + (sv.isActive ? "战斗场" : "备战区"); }
function slotTile(sv, label) {
	const letters = energyLetters(sv);
	const en = h("span", { class: "slot-en" });
	letters.slice(0, 8).forEach(function (l) { en.appendChild(l === "*" ? h("span", { class: "en en-sp sm", text: "特" }) : App.energy(l, "sm")); });
	return [App.cardEl(sv.top, { size: "s", key: "prompt" }), h("span", { class: "pick-info" }, h("b", { text: sv.top.name }), h("small", { text: where(sv) + " · HP " + sv.hp + "/" + sv.maxHp }), letters.length ? en : null, label && label.indexOf(sv.top.name) < 0 ? h("small", { class: "pick-label", text: App.zhPrompt(label) }) : null)];
}
function entryTile(e) {
	if (e.t === "card") return [App.cardEl(e.card, { size: "m", key: "prompt" }), h("span", { class: "pick-cap", text: e.label && e.label.indexOf(e.card.name) < 0 ? App.zhPrompt(e.label) : e.card.name })];
	if (e.t === "slot") return slotTile(e.slot, e.label);
	const kids = [];
	if (e.card) kids.push(App.cardEl(e.card, { size: "s", key: "prompt" }));
	kids.push(h("span", { class: "pick-text", text: App.zhPrompt(e.label || e.text) || "（选项）" }));
	return kids;
}
function tileClass(e) { return "pick pick-" + e.t + (e.t === "text" && e.card ? " pick-withcard" : ""); }

function showPrompt(p) {
	if (S.promptSheet && !S.promptSheet.closed) return;
	S.prompt = p;
	const ui = PROMPTS[p.kind] ? PROMPTS[p.kind](p) : stepPrompt(p);
	const sheet = App.sheet({ title: zh(App.zhPrompt(ui.title || p.title)), sub: ui.sub || "", body: ui.body, closable: false, modal: true, peek: true, className: "sheet-prompt" + (ui.tall ? " sheet-tall" : ""), buttons: [] });
	S.promptSheet = sheet;
	const refresh = function () { sheet.setButtons(ui.buttons()); };
	ui.onChange = refresh;
	refresh();
}
// a grid the player picks from; returns { el, picked: Set(index), refresh }
function picker(entries, o) {
	const picked = new Set();
	const el = h("div", { class: "pick-grid" + (o.list ? " pick-list" : "") });
	const tiles = [];
	entries.forEach(function (e, i) {
		const idx = e.index === undefined ? i : e.index;
		const disabled = idx < 0 || o.locked;
		const b = h("button", { type: "button", class: tileClass(e) + (idx < 0 ? " off" : ""), disabled: disabled && !o.viewDisabled ? true : null }, entryTile(e));
		if (idx < 0 && !o.locked) b.appendChild(h("span", { class: "pick-badge", text: "不可选" }));
		b.addEventListener("click", function () {
			if (disabled) { if (e.t === "card") App.showCard(e.card); return; }
			if (picked.has(idx)) picked.delete(idx);
			else {
				if (o.max === 1) picked.clear();
				else if (picked.size >= o.max) { App.toast("最多选 " + o.max + " 个", 1500); return; }
				picked.add(idx);
			}
			paintTiles();
			if (o.onChange) o.onChange();
			if (o.instant && picked.size === 1) o.instant(idx);
		});
		tiles.push([b, idx]);
		el.appendChild(b);
	});
	function paintTiles() { for (const t of tiles) t[0].classList.toggle("on", picked.has(t[1])); }
	return { el: el, picked: picked };
}
function countLabel(n, min, max) { return min === max ? "已选 " + n + " / " + max : "已选 " + n + "（" + min + " 到 " + max + " 个）"; }

const PROMPTS = {
	starting_player_choice: function (p) {
		return { title: "硬币是你赢了", body: h("p", { class: "confirm-text", text: "选择先攻还是后攻。先攻的第一个回合不能使用招式和支援者。" }), buttons: function () {
			return [{ label: "我后攻", kind: "plain", grow: true, onClick: function () { answer(p, false); } }, { label: "我先攻", kind: "primary", grow: true, onClick: function () { answer(p, true); } }];
		} };
	},
	mulligan_extra_draw: function (p) {
		return { title: "对手重抽了手牌", body: h("p", { class: "confirm-text", text: "对手起手没有基础宝可梦，重抽了 " + p.count + " 次。你可以多抽 " + p.count + " 张牌。" }), buttons: function () {
			return [{ label: "不抽", kind: "plain", onClick: function () { answer(p, false); } }, { label: "多抽 " + p.count + " 张", kind: "primary", grow: true, onClick: function () { answer(p, true); } }];
		} };
	},
	setup_active: function (p) {
		const ui = { title: "选 1 只基础宝可梦放到战斗场", sub: "开局准备" };
		const pk = picker(p.cards.map((c) => ({ t: "card", card: c, label: "" })), { max: 1, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: "放到战斗场", kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.cards[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	setup_bench: function (p) {
		const ui = { title: "要不要再放基础宝可梦到备战区", sub: "最多 5 只，也可以不放" };
		const pk = picker(p.cards.map((c) => ({ t: "card", card: c, label: "" })), { max: Math.min(5, p.cards.length), onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: pk.picked.size ? "放这 " + pk.picked.size + " 只，开始对战" : "不放，开始对战", kind: "primary", grow: true, onClick: function () { answer(p, Array.from(pk.picked).sort((a, b) => a - b).map((i) => p.cards[i])); } }]; };
		return ui;
	},
	take_prize: function (p) {
		const box = h("div", { class: "prize-pick" });
		p.slots.forEach(function (on, i) {
			box.appendChild(on ? h("button", { type: "button", class: "prize-btn", "aria-label": "第 " + (i + 1) + " 张奖赏卡", onclick: function () { answer(p, i); } }, App.cardBack("m")) : h("span", { class: "prize-btn gone" }));
		});
		return { title: "拿 1 张奖赏卡", sub: "点一张背面朝上的卡", body: box, buttons: function () { return []; } };
	},
	send_out: function (p) {
		const ui = { title: "选 1 只备战宝可梦上场", sub: "战斗宝可梦昏厥了" };
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: "派上场", kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.slots[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	retreat_energy: function (p) {
		const ui = { title: "选撤退要弃掉的能量", sub: "撤退需要 " + p.cost + " 个能量" };
		const pk = picker(p.energies.map((c) => ({ t: "card", card: c, label: "" })), { max: p.energies.length, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () {
			const chosen = Array.from(pk.picked).sort((a, b) => a - b).map((i) => p.energies[i]);
			return [{ label: "不撤退了", kind: "plain", onClick: function () { answer(p, null); } }, { label: "弃掉这些，继续", kind: "primary", grow: true, disabled: !S.match.retreatSelectionValid(p, chosen), onClick: function () { answer(p, chosen); } }];
		};
		return ui;
	},
	retreat_bench: function (p) {
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, instant: function (i) { answer(p, p.slots[i]); } });
		return { title: "换谁上场", sub: "点一只备战宝可梦", body: pk.el, buttons: function () { return [{ label: "不撤退了", kind: "plain", grow: true, onClick: function () { answer(p, null); } }]; } };
	},
	heavy_baton_target: function (p) {
		const ui = { title: p.title, sub: "把最多 " + p.count + " 个能量转给 1 只备战宝可梦" };
		const pk = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		ui.body = pk.el;
		ui.buttons = function () { return [{ label: "转给它", kind: "primary", grow: true, disabled: pk.picked.size !== 1, onClick: function () { answer(p, p.slots[Array.from(pk.picked)[0]]); } }]; };
		return ui;
	},
	exp_share_target: function (p) {
		const ui = { title: p.title || "学习装置", sub: "可以把 1 个基本能量转给这只宝可梦" };
		const en = picker(p.energies.map((c) => ({ t: "card", card: c, label: "" })), { max: 1, onChange: function () { ui.onChange(); } });
		const sl = picker(p.slots.map((s) => ({ t: "slot", slot: s, label: "" })), { max: 1, list: true, onChange: function () { ui.onChange(); } });
		if (p.slots.length === 1) { sl.picked.add(0); sl.el.firstChild.classList.add("on"); }
		ui.body = [h("h3", { class: "sec-title", text: "选 1 个能量" }), en.el, h("h3", { class: "sec-title", text: "转给" }), sl.el];
		ui.buttons = function () {
			return [{ label: "不转移", kind: "plain", onClick: function () { answer(p, null); } },
				{ label: "转移", kind: "primary", grow: true, disabled: en.picked.size !== 1 || sl.picked.size !== 1, onClick: function () { answer(p, { slot: p.slots[Array.from(sl.picked)[0]], energy: p.energies[Array.from(en.picked)[0]] }); } }];
		};
		return ui;
	},
};

// prompts that card effects ask for: pick cards / Pokémon, hand things out, place damage counters
function stepPrompt(p) {
	const ui = { title: p.title, tall: true };
	const who = p.actor === AI ? "对手的效果" : "";
	const src = p.source ? p.source.name : "";
	ui.sub = [who, src].filter(Boolean).join(" · ");
	const head = [];
	if (p.source) head.push(h("button", { type: "button", class: "chip " + App.typeClass(core.card(p.source.uid)), onclick: function () { App.showCard(p.source); } }, "查看「" + p.source.name + "」"));
	if (p.subject && (!p.source || p.subject.id !== p.source.id)) head.push(h("button", { type: "button", class: "chip", onclick: function () { App.showCard(p.subject); } }, "查看「" + p.subject.name + "」"));
	const headEl = head.length ? h("div", { class: "prompt-head" }, head) : null;
	const cancelBtn = function () { return p.cancel ? [{ label: p.cancelEmpty ? "不用" : "取消", kind: "plain", onClick: function () { answer(p, null); } }] : []; };

	if (p.mode === "pick" || p.mode === "slots") {
		const interactive = !p.readonly && p.clickable;
		const shown = interactive ? p.display.filter((e) => e.index >= 0) : p.display;
		const rest = interactive ? p.display.filter((e) => e.index < 0) : [];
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
				if (box.firstChild) { body.appendChild(h("h3", { class: "sec-title", text: g.slot ? where(g.slot) + " · " + g.slot.top.name : "场上" })); body.appendChild(box); }
			}
			const others = h("div", { class: "pick-grid" });
			tiles.forEach(function (t, pos) { if (!used.has(pos)) others.appendChild(t); });
			if (others.firstChild) body.appendChild(others);
		}
		const parts = [headEl];
		if (interactive && !shown.length) parts.push(h("p", { class: "muted", text: "这次没有可以选的卡。" }));
		parts.push(body);
		if (rest.length) {
			// the rest of the zone you are looking through (e.g. the whole deck during a search); built only when opened
			const det = h("details", { class: "rest" }, h("summary", { text: "看其余的 " + rest.length + " 张（这次不能选）" }));
			det.addEventListener("toggle", function () {
				if (!det.open || det.dataset.built) return;
				det.dataset.built = "1";
				const grid = h("div", { class: "pick-grid" });
				for (const e of rest) {
					const b = h("button", { type: "button", class: tileClass(e) + " off" }, entryTile(e));
					b.addEventListener("click", function () { if (e.t === "card") App.showCard(e.card); });
					grid.appendChild(b);
				}
				det.appendChild(grid);
			});
			parts.push(det);
		}
		const need = p.readonly ? "" : (p.max <= 0 ? "" : (p.min === p.max ? "选 " + p.max + " 个" : (p.min === 0 ? "最多选 " + p.max + " 个，也可以不选" : "选 " + p.min + " 到 " + p.max + " 个")));
		if (need) ui.sub = [ui.sub, need].filter(Boolean).join(" · ");
		if (p.hidden) ui.sub = [ui.sub, "看不到卡面"].filter(Boolean).join(" · ");
		ui.body = parts;
		ui.buttons = function () {
			const out = cancelBtn();
			for (const u of p.utility) out.push({ label: App.zhPrompt(u.label), kind: p.readonly || !p.clickable ? "primary" : "plain", grow: p.readonly || !p.clickable, onClick: function () { answer(p, u.indices); } });
			if (interactive && !(single && textOnly && shown.length && !p.utility.length)) {
				const n = pk.picked.size;
				out.push({ label: n === 0 && p.min === 0 ? "不选，继续" : "确定（" + countLabel(n, p.min, p.max) + "）", kind: "primary", grow: true, disabled: n < p.min || n > p.max, onClick: function () { answer(p, Array.from(pk.picked).sort((a, b) => a - b)); } });
			} else if (p.readonly && !p.utility.length) out.push({ label: "继续", kind: "primary", grow: true, onClick: function () { answer(p, []); } });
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
				const b = h("button", { type: "button", class: tileClass(e) + (idx < 0 ? " off" : "") + (cur === idx ? " on" : "") + (a ? " done" : "") }, entryTile(e));
				if (idx < 0) b.appendChild(h("span", { class: "pick-badge", text: "不可选" }));
				if (a) b.appendChild(h("span", { class: "pick-badge to", text: "→ " + nameOf(p.targets[a.target]) }));
				b.addEventListener("click", function () {
					if (idx < 0) { if (e.t === "card") App.showCard(e.card); return; }
					if (a) { assigns.splice(assigns.indexOf(a), 1); cur = -1; }
					else if (cur === idx) cur = -1;
					else { if (assigns.length >= limit) { App.toast("最多分配 " + limit + " 个", 1500); return; } cur = idx; }
					paintAssign(); ui.onChange();
				});
				srcBox.appendChild(b);
			});
			p.targets.forEach(function (e, t) {
				const n = perTarget(t);
				const b = h("button", { type: "button", class: tileClass(e) + (cur >= 0 && targetOk(t) ? " can" : "") + (cur >= 0 && !targetOk(t) ? " off" : "") }, entryTile(e));
				if (n) b.appendChild(h("span", { class: "pick-badge to", text: "已分配 " + n }));
				b.addEventListener("click", function () {
					if (cur < 0) { App.toast("先点上面要分配的那一张", 1600); return; }
					if (!targetOk(t)) { App.toast("不能分配给它", 1500, "bad"); return; }
					assigns.push({ source: cur, target: t }); cur = -1;
					paintAssign(); ui.onChange();
				});
				tgtBox.appendChild(b);
			});
			sumBox.textContent = cur >= 0 ? "再点下面的一个目标" : (assigns.length ? "已分配 " + assigns.length + (p.max > 0 ? " / " + p.max : "") + "，点已分配的可以收回" : "先点一张要分配的，再点目标");
		}
		paintAssign();
		const need = p.min === p.max && p.max > 0 ? "要分配 " + p.max + " 个" : (p.min > 0 ? "至少分配 " + p.min + " 个" : "可以不分配") + (p.max > 0 && p.min !== p.max ? "，最多 " + p.max + " 个" : "");
		ui.sub = [ui.sub, need].filter(Boolean).join(" · ");
		ui.body = [headEl, sumBox, h("h3", { class: "sec-title", text: "要分配的" }), srcBox, h("h3", { class: "sec-title", text: "分配给" }), tgtBox];
		ui.buttons = function () {
			const out = cancelBtn();
			const n = assigns.length;
			out.push({ label: n === 0 && p.min === 0 ? "不分配，继续" : "确定（已分配 " + n + "）", kind: "primary", grow: true, disabled: n < p.min || (p.max > 0 && n > p.max), onClick: function () { answer(p, assigns.map((a) => ({ source: a.source, target: a.target }))); } });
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
					h("button", { type: "button", class: "btn-icon", "aria-label": "减少", disabled: counts[t] > 0 ? null : true, onclick: function () { counts[t]--; paintCounters(); ui.onChange(); } }, icon("minus")),
					h("b", { text: String(counts[t]) }),
					h("button", { type: "button", class: "btn-icon", "aria-label": "增加", disabled: canAdd ? null : true, onclick: function () { counts[t]++; paintCounters(); ui.onChange(); } }, icon("plus")),
					h("button", { type: "button", class: "btn btn-ghost btn-sm", disabled: canAdd ? null : true, onclick: function () { counts[t] += left; paintCounters(); ui.onChange(); } }, "全放这")));
			list.appendChild(row);
		});
		sumBox.textContent = "还有 " + left + " 个伤害指示物要放（每个 10 点伤害）";
	}
	paintCounters();
	ui.sub = [ui.sub, "共 " + p.total + " 个伤害指示物" + (p.maxAssignments > 0 ? "，最多放到 " + p.maxAssignments + " 只身上" : "")].filter(Boolean).join(" · ");
	ui.body = [headEl, sumBox, list];
	ui.buttons = function () {
		const out = cancelBtn();
		const n = sum();
		out.push({ label: "确定（已放 " + n + " / " + p.total + "）", kind: "primary", grow: true, disabled: !(n === p.total || (p.allowPartial && n <= p.total)), onClick: function () { answer(p, counts.map((c, t) => ({ target: t, counters: c })).filter((x) => x.counters > 0)); } });
		return out;
	};
	return ui;
}
})();
