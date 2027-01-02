// 牌桌 · fx: what happened on the table, turned into a list of animation steps (plan), and the code that plays
// such a list on the page (create).
//
// The plan is made from two pictures of the table - before and after one action - and from what the engine reported
// about the action. It is plain data, made by a pure function, so the tests can look at it in Node. Only what a
// player at the table can see goes into it: the pictures hold no card of the opponent's hand, deck or prizes, and
// the records name such cards only when they are discarded, played or shown to both players (see core.js).
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGFx = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// ====================================================================== the table as plain values
function cardLite(c) { return c ? { id: c.id, uid: c.uid, print: c.print || null, name: c.name || "" } : null; }
function slotLite(s, index) {
	return {
		key: s.key, owner: s.owner, active: !!s.isActive, index: index, top: cardLite(s.top),
		stack: s.stack.map(function (c) { return c.id; }), names: s.stack.map(function (c) { return c.name || ""; }), energies: s.energies.map(cardLite), tools: s.tools.map(cardLite),
		hp: s.hp, maxHp: s.maxHp, damage: s.damage || 0, status: s.status.slice().sort(),
	};
}
// snap: what Match.snapshot() returns; me: the seat whose hand may be looked at
function lite(snap, me) {
	return {
		phase: snap.phase, turn: snap.turn, current: snap.current,
		stadium: cardLite(snap.stadium), stadiumOwner: snap.stadiumOwner,
		players: snap.players.map(function (p, who) {
			return {
				deck: p.deckCount, handCount: p.handCount, hand: who === me ? p.hand.map(cardLite) : null,
				discard: p.discard.map(cardLite), lost: p.lost.map(cardLite), prizes: p.prizeCount,
				active: p.active ? slotLite(p.active, -1) : null, bench: p.bench.map(slotLite),
			};
		}),
	};
}

// ====================================================================== the plan
// A place on the table: { slot: key } a Pokémon ({ slot, cell } one that is not there yet: cell is its spot,
// "<player>:a" the active spot, "<player>:<n>" the n-th of the bench), { card: id } a card in the human's hand,
// { zone: "hand" | "deck" | "discard" | "prizes" | "lost" | "stadium", who } a pile or counter.
const PLAYS = { play_trainer: "trainer", play_stadium: "stadium", play_tool: "tool", play_pokemon: "pokemon", evolve: "evolve", attach_energy: "energy" };
const ZONES = { deck: "deck", hand: "hand", discard: "discard", discard_pile: "discard", prizes: "prizes", prize: "prizes", lost: "lost", lost_zone: "lost", stadium: "stadium" };
function zoneName(z) { return ZONES[z] || ""; }
function slotsOf(l) {
	const m = new Map();
	for (const p of l.players) { if (p.active) m.set(p.active.key, p.active); for (const s of p.bench) m.set(s.key, s); }
	return m;
}
// every card that can be seen, by its id: where it is
function whereIs(l) {
	const w = new Map();
	l.players.forEach(function (p, who) {
		for (const s of (p.active ? [p.active] : []).concat(p.bench)) {
			for (const id of s.stack) w.set(id, { slot: s.key });
			for (const c of s.energies) w.set(c.id, { slot: s.key });
			for (const c of s.tools) w.set(c.id, { slot: s.key });
		}
		for (const c of p.discard) w.set(c.id, { zone: "discard", who: who });
		for (const c of p.lost) w.set(c.id, { zone: "lost", who: who });
		if (p.hand) for (const c of p.hand) w.set(c.id, { card: c.id, zone: "hand", who: who });
	});
	if (l.stadium) w.set(l.stadium.id, { zone: "stadium", who: l.stadiumOwner });
	return w;
}

// prev, next: lite(); recs: the records of the action (Match.log entries); opts: { me, actor }
// -> null when there is nothing to compare, else { pre: [beat], apply: {...}, post: [beat], empty }
function plan(prev, next, recs, opts) {
	if (!prev || !next) return null;
	opts = opts || {};
	recs = recs || [];
	const me = opts.me || 0;
	const P = slotsOf(prev), N = slotsOf(next), was = whereIs(prev), is = whereIs(next);
	// what the records say about cards whose way cannot be read off the two pictures
	const told = new Map();
	for (const r of recs) if (r.cards) for (const c of r.cards) told.set(c.id, { from: zoneName(r.from), to: zoneName(r.to), who: r.player });
	const playedFromHand = function (who, uid) { return recs.some(function (r) { return r.player === who && r.uid === uid && !r.byEffect && PLAYS[r.kind]; }); };
	const origin = function (c, who) {
		const w = was.get(c.id);
		if (w) return w;
		const t = told.get(c.id);
		if (t && t.from) return { zone: t.from, who: t.who };
		if (who !== me && playedFromHand(who, c.uid)) return { zone: "hand", who: who };
		if (next.players[who].deck < prev.players[who].deck || who === me) return { zone: "deck", who: who };
		return { zone: "hand", who: who };
	};
	const dest = function (c, who) {
		const w = is.get(c.id);
		if (w) return w;
		const t = told.get(c.id);
		if (t && t.to) return { zone: t.to, who: t.who };
		// It is in none of the places that are open to both players: the opponent may have taken it into the hand,
		// otherwise it went into the deck.
		if (who !== me && next.players[who].handCount > prev.players[who].handCount && next.players[who].deck <= prev.players[who].deck) return { zone: "hand", who: who };
		return { zone: "deck", who: who };
	};

	const apply = { who: opts.actor == null ? -1 : opts.actor, enter: [], exit: [], evolve: [], moved: [], nums: [], energy: [], tools: [], status: [], notes: [], stadium: null, handIn: [], handOut: [], counts: [] };
	const parts = function (list, key, who, a, b) {
		const had = new Set(a.map(function (c) { return c.id; })), has = new Set(b.map(function (c) { return c.id; }));
		const added = b.filter(function (c) { return !had.has(c.id); }).map(function (c) { return { card: c, from: origin(c, who) }; });
		const removed = a.filter(function (c) { return !has.has(c.id); }).map(function (c) { return { card: c, to: dest(c, who) }; });
		if (added.length || removed.length) list.push({ slot: key, who: who, added: added, removed: removed });
	};
	N.forEach(function (n, key) {
		const p = P.get(key);
		if (!p) { apply.enter.push({ slot: key, who: n.owner, card: n.top, cell: n.owner + ":" + (n.active ? "a" : n.index), from: origin(n.top, n.owner) }); return; }
		if (p.owner !== n.owner || p.active !== n.active || p.index !== n.index) apply.moved.push({ slot: key, who: n.owner, active: n.active });
		if (p.top.id !== n.top.id) apply.evolve.push({ slot: key, who: n.owner, card: n.top, from: origin(n.top, n.owner) });
		if (n.damage !== p.damage) apply.nums.push({ slot: key, who: n.owner, n: p.damage - n.damage });
		parts(apply.energy, key, n.owner, p.energies, n.energies);
		parts(apply.tools, key, n.owner, p.tools, n.tools);
		const added = n.status.filter(function (k) { return p.status.indexOf(k) < 0; }), gone = p.status.filter(function (k) { return n.status.indexOf(k) < 0; });
		if (added.length || gone.length) apply.status.push({ slot: key, who: n.owner, added: added, removed: gone });
	});
	// Which of the Pokémon that left were knocked out: the record gives the owner and a name. The name may be that of
	// an earlier stage (the Pokémon was devolved first) or of a later one (it evolved earlier in the same step).
	const left = [];
	P.forEach(function (p, key) { if (!N.has(key)) left.push(p); });
	const out = new Set();
	const kos = recs.filter(function (r) { return r.kind === "knockout"; }).map(function (r) { return { player: r.player, pokemon: r.pokemon, done: false }; });
	const claim = function (r, test) {
		if (r.done) return;
		const hit = left.find(function (p) { return !out.has(p.key) && p.owner === r.player && test(p); });
		if (hit) { out.add(hit.key); r.done = true; }
	};
	for (const r of kos) claim(r, function (p) { return p.top.name === r.pokemon; });
	for (const r of kos) claim(r, function (p) { return p.names.indexOf(r.pokemon) >= 0; });
	for (const r of kos) claim(r, function () { return true; });
	for (const p of left) {
		let n = 0;
		for (const r of recs) if (r.kind === "damage_dealt" && r.target === p.top.name) n += r.damage || 0;
		apply.exit.push({ slot: p.key, who: p.owner, card: p.top, how: out.has(p.key) ? "ko" : "moved", to: dest(p.top, p.owner), n: n ? -n : 0 });
	}
	const ps = prev.stadium, ns = next.stadium;
	if ((ps ? ps.id : 0) !== (ns ? ns.id : 0)) {
		apply.stadium = {
			put: ns ? { card: ns, who: next.stadiumOwner, from: origin(ns, next.stadiumOwner) } : null,
			gone: ps ? { card: ps, who: prev.stadiumOwner, to: dest(ps, prev.stadiumOwner) } : null,
		};
	}
	const ph = prev.players[me].hand || [], nh = next.players[me].hand || [];
	const hadIds = new Set(ph.map(function (c) { return c.id; })), hasIds = new Set(nh.map(function (c) { return c.id; }));
	for (const c of nh) if (!hadIds.has(c.id)) apply.handIn.push({ card: c, from: origin(c, me) });
	for (const c of ph) if (!hasIds.has(c.id)) apply.handOut.push({ card: c, to: dest(c, me) });
	for (let who = 0; who < 2; who++) {
		const a = prev.players[who], b = next.players[who];
		const c = { who: who, hand: b.handCount - a.handCount, deck: b.deck - a.deck, discard: b.discard.length - a.discard.length, prizes: b.prizes - a.prizes, lost: b.lost.length - a.lost.length };
		if (c.hand || c.deck || c.discard || c.prizes || c.lost) apply.counts.push(c);
	}

	// ---- before the table changes: the card the opponent plays, an ability, an attack, coins
	const pre = [], post = [];
	for (const r of recs) {
		if (!PLAYS[r.kind] || r.player === me || r.byEffect || !r.uid) continue;
		const tag = PLAYS[r.kind];
		const b = { t: "show", who: r.player, card: { uid: r.uid, print: null, name: r.cardName || "" }, tag: tag, to: null };
		let hit = null;
		if (tag === "pokemon") hit = apply.enter.find(function (x) { return x.who === r.player && x.card.uid === r.uid && !x.shown; });
		else if (tag === "evolve") {
			hit = apply.evolve.find(function (x) { return x.who === r.player && !x.shown && (r.cardId ? x.card.id === r.cardId : x.card.uid === r.uid); });
			// evolved and gone again within the same step: the card still goes to the Pokémon that was there
			const gone = hit ? null : apply.exit.find(function (x) { return x.who === r.player && x.card.name === r.base; });
			if (gone) b.to = { slot: gone.slot };
		}
		else if (tag === "energy" || tag === "tool") {
			for (const x of (tag === "energy" ? apply.energy : apply.tools)) {
				if (x.who !== r.player) continue;
				const a = x.added.find(function (y) { return y.card.uid === r.uid && !y.shown; });
				if (a) { a.shown = true; b.card.print = a.card.print; b.to = { slot: x.slot }; break; }
			}
		} else if (tag === "stadium") {
			if (apply.stadium && apply.stadium.put && apply.stadium.put.card.uid === r.uid) { apply.stadium.put.shown = true; b.card.print = apply.stadium.put.card.print; }
			b.to = { zone: "stadium", who: r.player };
		} else {
			const before = new Set(prev.players[r.player].discard.map(function (c) { return c.id; }));
			const c = next.players[r.player].discard.find(function (x) { return x.uid === r.uid && !before.has(x.id); });
			if (c) b.card.print = c.print;
			b.to = { zone: "discard", who: r.player };
		}
		if (hit) { hit.shown = true; b.card.print = hit.card.print; b.to = hit.cell ? { slot: hit.slot, cell: hit.cell } : { slot: hit.slot }; }
		if (!b.to) b.to = { zone: "discard", who: r.player };
		pre.push(b);
	}
	for (const r of recs) {
		if (r.kind !== "use_ability") continue;
		if (r.note) {                // not an ability: something that happened to a Pokémon (it was kept from being Knocked Out)
			const named = function (p) { return p.owner === r.player && p.top.name === r.pokemon; };
			const hit = (r.slotKey && N.has(r.slotKey)) ? N.get(r.slotKey) : Array.from(N.values()).find(named);
			if (hit) apply.notes.push({ slot: hit.key, who: r.player, key: r.note, name: r.tool || "" });
			continue;
		}
		if (!r.ability) continue;    // a notice of the engine's (how many prize cards are taken), not something to show on a Pokémon
		let key = r.slotKey || 0;
		if (!key || !P.has(key)) {
			// the Pokémon is not on the table any more when the ability is reported (some discard themselves as part
			// of it): it is the one of that name that was there before, first of all one that has left
			const named = function (p) { return p.owner === r.player && p.top.name === r.pokemon; };
			const hit = left.find(named) || Array.from(P.values()).find(named);
			if (hit) key = hit.key; else if (!N.has(key)) key = 0;
		}
		pre.push({ t: "ability", who: r.player, slot: key, name: r.ability || "" });
	}
	for (const r of recs) if (r.kind === "use_stadium") pre.push({ t: "stadiumUse", who: r.player, name: r.cardName || "" });
	for (const r of recs) {
		if (r.kind !== "retreat" || r.player === me) continue;
		const a = prev.players[r.player] && prev.players[r.player].active;
		if (a) pre.push({ t: "note", who: r.player, slot: a.key, key: "retreat" });
	}
	const atk = recs.find(function (r) { return r.kind === "attack" && (r.player === 0 || r.player === 1); });
	if (atk) {
		const foe = 1 - atk.player;
		// (the attacker may have come to the active spot within this very step: then it is found where it stood before)
		const mine = prev.players[atk.player].active || next.players[atk.player].active, theirs = prev.players[foe].active;
		const targets = [];
		for (const x of apply.nums) if (x.who === foe && x.n < 0) targets.push(x.slot);
		for (const x of apply.exit) if (x.who === foe && x.how === "ko" && targets.indexOf(x.slot) < 0) targets.push(x.slot);
		if (theirs) {
			const i = targets.indexOf(theirs.key);
			if (i > 0) { targets.splice(i, 1); targets.unshift(theirs.key); } else if (i < 0 && !targets.length) targets.push(theirs.key);
		}
		pre.push({ t: "attack", who: atk.player, slot: mine ? mine.key : 0, name: atk.attack || "", targets: targets });
	}
	const flips = recs.filter(function (r) { return r.kind === "coin"; }).map(function (r) { return !!r.coin; });
	if (flips.length) pre.push({ t: "coin", who: recs.find(function (r) { return r.kind === "coin"; }).player, flips: flips });

	// ---- after the table has changed, in the order things were reported
	for (const r of recs) {
		const ids = r.player === me && r.cards ? r.cards.map(function (c) { return c.id; }) : [];
		if (r.kind === "draw_card" && r.count > 0) post.push({ t: "draw", who: r.player, n: r.count, ids: ids });
		else if (r.kind === "take_prize") post.push({ t: "prize", who: r.player, n: r.count || 1, ids: ids });
		else if (r.kind === "discard" && r.player !== me && r.cards && r.cards.length && (r.from === "hand" || r.from === "deck")) post.push({ t: "discard", who: r.player, from: r.from, cards: r.cards.map(cardLite) });
		else if (r.kind === "public_reveal" && r.player !== me && r.cards && r.cards.length) post.push({ t: "reveal", who: r.player, from: zoneName(r.from) || "deck", to: zoneName(r.to) || "hand", cards: r.cards.map(cardLite) });
		else if (r.kind === "turn_start" && (r.player === 0 || r.player === 1)) post.push({ t: "banner", who: r.player, turn: r.turn });
	}
	// the cards that reach the human's hand by a draw or as a prize show up when that beat is played
	post.forEach(function (b, i) {
		if ((b.t !== "draw" && b.t !== "prize") || b.who !== me) return;
		for (const id of b.ids) { const e = apply.handIn.find(function (x) { return x.card.id === id; }); if (e) e.beat = i; }
	});
	const quiet = !apply.enter.length && !apply.exit.length && !apply.evolve.length && !apply.moved.length && !apply.nums.length && !apply.energy.length && !apply.tools.length &&
		!apply.status.length && !apply.notes.length && !apply.stadium && !apply.handIn.length && !apply.handOut.length && !apply.counts.length;
	return { pre: pre, apply: apply, post: post, quiet: quiet, empty: quiet && !pre.length && !post.length };
}

// ====================================================================== how long things take
// Milliseconds the game waits for each part, at normal speed. "theirs" is the opponent's version.
const BASE = {
	show: [0, 1000], ability: [200, 520], stadiumUse: [180, 460], note: [0, 380], attack: [320, 460], coin: [420, 420], coinEach: 190,
	applyKo: [420, 560], applySwitch: [300, 460], applyMove: [240, 340], applyQuiet: [0, 60],
	draw: [220, 300], drawEach: 60, prize: [300, 420], discard: [0, 760], reveal: [0, 1000], banner: [520, 640],
};
const CAP = 3400;            // one action never holds the game longer than this (times the speed factor)
function beatMs(b, me) {
	const k = b.who === me ? 0 : 1;
	switch (b.t) {
		case "coin": return BASE.coin[k] + BASE.coinEach * Math.min(b.flips.length, 4);
		case "draw": return BASE.draw[k] + BASE.drawEach * (Math.min(b.n, 5) - 1);
		default: return BASE[b.t] ? BASE[b.t][k] : 0;
	}
}
// -> { pre: [ms], apply: ms, post: [ms], total }
function clock(p, me, factor) {
	const ap = p.apply, k = ap.who === me ? 0 : 1;
	// counters that change and cards that wait for their draw to be shown need no time of their own
	const moves = ap.enter.length || ap.exit.length || ap.evolve.length || ap.moved.length || ap.nums.length || ap.energy.length || ap.tools.length || ap.status.length ||
		ap.notes.length || ap.stadium || ap.handOut.length || ap.handIn.some(function (x) { return x.beat == null; });
	let a = BASE.applyQuiet[k];
	if (ap.exit.some(function (x) { return x.how === "ko"; })) a = BASE.applyKo[k];
	else if (ap.moved.some(function (x) { return x.active; })) a = BASE.applySwitch[k];
	else if (moves) a = BASE.applyMove[k];
	const out = { pre: p.pre.map(function (b) { return beatMs(b, me); }), apply: a, post: p.post.map(function (b) { return beatMs(b, me); }) };
	let total = a;
	for (const x of out.pre) total += x;
	for (const x of out.post) total += x;
	const f = (factor || 1) * (total > CAP ? CAP / total : 1);
	const sc = function (x) { return Math.round(x * f); };
	out.pre = out.pre.map(sc); out.post = out.post.map(sc); out.apply = sc(out.apply);
	out.total = out.apply + out.pre.reduce(function (s, x) { return s + x; }, 0) + out.post.reduce(function (s, x) { return s + x; }, 0);
	out.factor = f;
	return out;
}

// ====================================================================== playing a plan on the page
const RATIO = 63 / 88;
const IN = "cubic-bezier(.2,.7,.3,1)", OUT = "cubic-bezier(.5,0,.75,.6)";      // arriving: fast, then settling; leaving: gathering speed
// env: { board, layer, me, speed(): factor, cardEl(card, size), backEl(), chipEl(kind, card), text(key, data) }
function create(env) {
	const me = env.me || 0;
	const timers = new Set(), live = new Set(), nodes = new Set(), hidden = new Set();
	let run = null, serial = 0;

	const later = function (ms, fn) {
		const my = serial;
		const id = setTimeout(function () {
			timers.delete(id);
			if (my !== serial) return;
			try { fn(); } catch (e) { fail(e); }
		}, Math.max(0, ms));
		timers.add(id);
		return id;
	};
	const tween = function (el, frames, ms, more) {
		if (!el || typeof el.animate !== "function") return null;
		let a = null;
		try { a = el.animate(frames, Object.assign({ duration: Math.max(1, ms), easing: "cubic-bezier(.22,.68,.32,1)", fill: "both" }, more || {})); } catch (e) { return null; }
		live.add(a);
		const off = function () { live.delete(a); };
		a.addEventListener("finish", off); a.addEventListener("cancel", off);
		return a;
	};
	const put = function (node, r, life) {
		const st = node.style;
		st.position = "absolute"; st.left = r.x.toFixed(1) + "px"; st.top = r.y.toFixed(1) + "px";
		if (r.w) st.width = r.w.toFixed(1) + "px";
		if (r.h) st.height = r.h.toFixed(1) + "px";
		env.layer.appendChild(node);
		nodes.add(node);
		if (life) later(life, function () { drop(node); });
		return node;
	};
	const drop = function (node) { nodes.delete(node); if (node.parentNode) node.parentNode.removeChild(node); };
	const hide = function (el) { if (el) { el.style.visibility = "hidden"; hidden.add(el); } };
	const unhide = function (el) {
		if (!el) return;
		el.style.visibility = "";
		if (el.getAttribute("style") === "") el.removeAttribute("style");          // leave it as it was made
		hidden.delete(el);
	};
	const div = function (cls, text) { const d = document.createElement("div"); d.className = cls; if (text != null) d.textContent = text; return d; };
	const copy = function (el) {
		const c = el.cloneNode(true);
		c.removeAttribute("data-slot"); c.removeAttribute("data-card"); c.removeAttribute("data-fx"); c.removeAttribute("data-cell"); c.removeAttribute("id");
		c.classList.add("fx-copy");
		c.classList.remove("can-target", "dim", "sel", "playable", "fresh", "can-use");
		c.style.visibility = "";
		return c;
	};

	// ---- where things are, relative to the layer
	const capture = function () {
		const L = env.layer.getBoundingClientRect();
		const rel = function (el) { const r = el.getBoundingClientRect(); return { x: r.left - L.left, y: r.top - L.top, w: r.width, h: r.height, cx: r.left - L.left + r.width / 2, cy: r.top - L.top + r.height / 2 }; };
		const cap = { w: L.width, h: L.height, slots: new Map(), cards: new Map(), zones: {}, cells: {}, slotEls: new Map(), cardEls: new Map(), zoneEls: {} };
		const all = env.board.querySelectorAll("[data-slot], [data-card], [data-fx], [data-cell]");
		for (let i = 0; i < all.length; i++) {
			const el = all[i], ds = el.dataset, r = rel(el);
			if (ds.slot) { cap.slots.set(Number(ds.slot), r); cap.slotEls.set(Number(ds.slot), el); }
			if (ds.card) { cap.cards.set(Number(ds.card), r); cap.cardEls.set(Number(ds.card), el); }
			if (ds.fx) { cap.zones[ds.fx] = r; cap.zoneEls[ds.fx] = el; }
			if (ds.cell) cap.cells[ds.cell] = r;
		}
		return cap;
	};
	const zoneKey = function (ref) {
		const mine = ref.who === me;
		switch (ref.zone) {
			case "hand": return mine ? "myHand" : "oppHand";
			case "deck": return mine ? "myDeck" : "oppDeck";
			case "discard": case "lost": return mine ? "myDiscard" : "oppDiscard";
			case "prizes": return mine ? "myPrizes" : "oppPrizes";
			case "stadium": return "stadium";
		}
		return "";
	};
	const box = function (cx, cy, w, h) { return { x: cx - w / 2, y: cy - h / 2, w: w, h: h, cx: cx, cy: cy }; };
	// the rectangle of a place; a card-shaped spot inside the big ones
	const at = function (cap, ref) {
		if (!ref || !cap) return null;
		if (ref.slot != null && cap.slots.has(ref.slot)) return cap.slots.get(ref.slot);
		if (ref.cell) {              // a spot that is not drawn yet (a sixth Pokémon on a bench made longer): the end of the row
			const spot = cap.cells[ref.cell] || cap.cells[ref.cell.charAt(0) + ":4"];
			if (spot) return spot;
		}
		if (ref.card != null && cap.cards.has(ref.card)) return cap.cards.get(ref.card);
		if (!ref.zone) return null;
		const z = cap.zones[zoneKey(ref)];
		if (!z) return null;
		if (ref.zone === "hand" && ref.who === me) { const h = Math.min(z.h * 0.8, 120); return box(z.cx, z.cy, h * RATIO, h); }
		if (z.w > z.h * 1.6) { const h = z.h; return box(z.cx, z.cy, h * RATIO, h); }
		return z;
	};
	// how much smaller or bigger a thing is at rectangle a than at b (it keeps its shape)
	const ratio = function (a, b) { return Math.max(0.05, Math.min(a.w / Math.max(1, b.w), a.h / Math.max(1, b.h))).toFixed(3); };
	// a node that starts at one rectangle and ends at another (it is laid out at the end one)
	const fromTo = function (a, b, o0, o1) {
		return [{ transform: "translate(" + (a.cx - b.cx).toFixed(1) + "px," + (a.cy - b.cy).toFixed(1) + "px) scale(" + ratio(a, b) + ")", opacity: o0 == null ? 1 : o0 },
			{ transform: "none", opacity: o1 == null ? 1 : o1 }];
	};
	const toFrom = function (a, b, o0, o1) {     // laid out at a, flies to b
		return [{ transform: "none", opacity: o0 == null ? 1 : o0 },
			{ transform: "translate(" + (b.cx - a.cx).toFixed(1) + "px," + (b.cy - a.cy).toFixed(1) + "px) scale(" + ratio(b, a) + ")", opacity: o1 == null ? 1 : o1 }];
	};
	// the real element stays hidden while a copy of it travels to its place
	const arrive = function (real, to, from, ms, delay, o0) {
		if (!real || !to) return;
		if (!from) from = box(to.cx, to.cy, to.w * 0.6, to.h * 0.6);
		const c = copy(real);
		hide(real);
		put(c, to, 0);
		const a = tween(c, fromTo(from, to, o0 == null ? 1 : o0, 1), ms, { delay: delay || 0 });
		const end = function () { drop(c); unhide(real); };
		if (a) { a.addEventListener("finish", end); a.addEventListener("cancel", end); } else end();
	};
	const leave = function (node, from, to, ms, delay) {
		put(node, from, (delay || 0) + ms + 40);
		if (to) tween(node, toFrom(from, to, 1, 0.1), ms, { delay: delay || 0, easing: "cubic-bezier(.4,0,.8,.7)" });
		else tween(node, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.85)" }], ms, { delay: delay || 0 });
	};
	const chip = function (text, r, where, life, cls) {
		const c = div("fx-chip" + (cls ? " " + cls : ""), text);
		const y = where === "above" ? r.y - 6 : (where === "below" ? r.y + r.h + 6 : (where === "low" ? r.y + r.h * 0.72 : r.cy));
		put(c, { x: r.cx, y: y }, life);
		c.dataset.where = where || "mid";
		tween(c, [{ opacity: 0, transform: "translate(-50%, -50%) scale(.8)" }, { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.18 }, { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.75 }, { opacity: 0, transform: "translate(-50%, -70%) scale(1)" }], life, { easing: "linear" });
		return c;
	};
	const ring = function (r, ms, cls) {
		const n = put(div("fx-ring" + (cls ? " " + cls : "")), r, ms + 40);
		tween(n, [{ opacity: 0.95, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.18)" }], ms, { easing: "ease-out" });
	};
	const flash = function (r, cls, ms) {
		const n = put(div("fx-flash " + cls), r, ms + 40);
		tween(n, [{ opacity: 0.85 }, { opacity: 0 }], ms, { easing: "ease-out" });
	};
	const number = function (r, n, delay) {
		const el = div("fx-num " + (n < 0 ? "hurt" : "heal"), (n < 0 ? "−" : "+") + Math.abs(n));
		put(el, { x: r.cx, y: r.cy }, (delay || 0) + 1000);
		tween(el, [{ opacity: 0, transform: "translate(-50%, -30%) scale(.5)" }, { opacity: 1, transform: "translate(-50%, -60%) scale(1.25)", offset: 0.16 }, { opacity: 1, transform: "translate(-50%, -85%) scale(1)", offset: 0.6 }, { opacity: 0, transform: "translate(-50%, -135%) scale(1)" }], 950, { delay: delay || 0, easing: "linear" });
	};
	const bump = function (cap, name) {
		const el = cap && cap.zoneEls[name];
		if (!el) return;
		el.classList.remove("fx-bump"); void el.offsetWidth; el.classList.add("fx-bump");
		later(520, function () { el.classList.remove("fx-bump"); });
	};

	// ---- the parts of a plan
	const f = function () { return run ? run.clock.factor : 1; };
	const preBeat = function (b, ms) {
		const cap = capture();
		if (b.t === "show") {
			const w = Math.min(cap.w * 0.5, 230), h = w / RATIO;
			const mid = box(cap.w / 2, Math.max(h / 2 + 34, cap.h * 0.35), w, h);
			const from = at(cap, { zone: "hand", who: b.who }) || box(cap.w / 2, 0, 30, 42);
			const to = at(cap, b.to) || at(cap, { zone: "discard", who: b.who }) || box(cap.w / 2, cap.h * 0.3, 30, 42);
			const wrap = div("fx-show");
			wrap.appendChild(env.cardEl(b.card, "show"));
			put(wrap, mid, ms + 40);
			const t = function (r, o) { return { transform: "translate(" + (r.cx - mid.cx).toFixed(1) + "px," + (r.cy - mid.cy).toFixed(1) + "px) scale(" + Math.max(0.08, r.h / mid.h).toFixed(3) + ")", opacity: o }; };
			tween(wrap, [Object.assign(t(from, 0.25), { easing: IN }), { transform: "none", opacity: 1, offset: 0.24 }, { transform: "none", opacity: 1, offset: 0.74, easing: OUT }, t(to, 0.15)], ms, { easing: "linear" });
			const label = env.text("show", b);
			if (label) {
				const c = div("fx-chip fx-tag", label);
				put(c, { x: mid.cx, y: mid.y - 4 }, Math.round(ms * 0.78));
				tween(c, [{ opacity: 0, transform: "translate(-50%, -80%)" }, { opacity: 1, transform: "translate(-50%, -100%)", offset: 0.3 }, { opacity: 1, transform: "translate(-50%, -100%)", offset: 0.9 }, { opacity: 0, transform: "translate(-50%, -100%)" }], Math.round(ms * 0.78), { easing: "linear" });
			}
			if (b.to && b.to.slot != null && at(cap, b.to)) later(ms * 0.92, function () { ring(at(cap, b.to), 380 * f(), ""); });
		} else if (b.t === "ability") {
			const r = cap.slots.get(b.slot);
			if (r) { ring(r, Math.max(300, ms), "fx-ring-ab"); chip(env.text("ability", b), r, b.who === me ? "above" : "below", Math.max(700, ms + 300), "fx-chip-ab"); }
			// an ability of a card that is not on the table (in the hand, in the discard pile): named on that player's side
			else chip(env.text("ability", b), box(cap.w / 2, cap.h * (b.who === me ? 0.62 : 0.3), 10, 10), "mid", Math.max(700, ms + 300), "fx-chip-ab");
		} else if (b.t === "note") {
			const r = cap.slots.get(b.slot);
			if (r && ms > 0) { ring(r, Math.max(300, ms), ""); chip(env.text(b.key, b), r, b.who === me ? "above" : "below", Math.max(700, ms + 400), ""); }
		} else if (b.t === "stadiumUse") {
			const r = cap.zones.stadium;
			if (r) { ring(r, Math.max(300, ms), "fx-ring-ab"); chip(env.text("stadiumUse", b), r, "below", Math.max(700, ms + 300), "fx-chip-ab"); }
		} else if (b.t === "attack") {
			const a = cap.slots.get(b.slot), el = cap.slotEls.get(b.slot);
			const t = b.targets.length ? cap.slots.get(b.targets[0]) : null;
			if (a && el) {
				const dx = t ? (t.cx - a.cx) * 0.34 : 0, dy = t ? (t.cy - a.cy) * 0.34 : (b.who === me ? -a.h * 0.3 : a.h * 0.3);
				const c = copy(el);
				hide(el);
				put(c, a, ms + 30);
				c.classList.add("fx-lunge");
				const an = tween(c, [{ transform: "none", easing: "ease-out" }, { transform: "translate(" + (-dx * 0.12).toFixed(1) + "px," + (-dy * 0.12).toFixed(1) + "px) scale(1.04)", offset: 0.26, easing: "cubic-bezier(.6,0,.9,.5)" },
					{ transform: "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(1.08)", offset: 0.55, easing: "ease-out" }, { transform: "none" }], ms, { easing: "linear" });
				const end = function () { unhide(el); };
				if (an) { an.addEventListener("finish", end); an.addEventListener("cancel", end); } else end();
				if (b.name) chip(env.text("attack", b), a, b.who === me ? "above" : "below", Math.max(900, ms + 500), "fx-chip-atk");
			}
			if (t) later(ms * 0.55, function () { flash(t, "hit", 300 * f()); });
		} else if (b.t === "coin") {
			const row = div("fx-coins");
			row.appendChild(div("fx-coin-cap", env.text("coin", b)));
			const shown = b.flips.slice(0, 6);
			shown.forEach(function (heads, i) {
				const c = div("fx-coin " + (heads ? "heads" : "tails"), env.text(heads ? "heads" : "tails"));
				// (2.1.0) the coin that is chosen, as it fell; the word stays under it - a picture alone would not say which side it is
				const pic = env.coin ? env.coin(heads) : null;
				if (pic) { const word = div("fx-coin-word", c.textContent); c.textContent = ""; c.classList.add("has-pic"); c.appendChild(pic); c.appendChild(word); }
				row.appendChild(c);
				tween(c, [{ opacity: 0, transform: "rotateY(540deg) scale(.5)" }, { opacity: 1, transform: "rotateY(0deg) scale(1)" }], Math.max(160, 260 * f()), { delay: i * BASE.coinEach * f(), easing: "ease-out" });
			});
			if (b.flips.length > shown.length) row.appendChild(div("fx-coin-more", "+" + (b.flips.length - shown.length)));
			put(row, { x: cap.w / 2, y: cap.zones.mid ? cap.zones.mid.cy : cap.h * 0.4 }, ms + 420);
			tween(row, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], ms + 400, { easing: "linear" });
		}
	};

	const applyPart = function (p, ms) {
		const ap = p.apply;
		const before = capture();
		// what is about to vanish: copies, left where the things are
		const going = [];
		for (const x of ap.exit) { const el = before.slotEls.get(x.slot); if (el) going.push({ x: x, node: copy(el), r: before.slots.get(x.slot) }); }
		const outHand = [];
		for (const x of ap.handOut) { const el = before.cardEls.get(x.card.id); if (el) outHand.push({ x: x, node: copy(el), r: before.cards.get(x.card.id) }); }
		let oldStadium = null;
		if (ap.stadium && ap.stadium.gone && before.zoneEls.stadium) oldStadium = { node: copy(before.zoneEls.stadium), r: before.zones.stadium };
		const oldBar = new Map();
		for (const x of ap.nums) { const el = before.slotEls.get(x.slot); const bar = el && el.querySelector(".slot-hp i"); if (bar) oldBar.set(x.slot, bar.style.width); }
		// a Pokémon that evolves stays as it was until the new card has reached it
		const oldForm = new Map();
		for (const x of ap.evolve) { const el = before.slotEls.get(x.slot); if (el && !x.shown) oldForm.set(x.slot, copy(el)); }

		run.hooks.paint();
		run.painted = true;
		const cur = capture();
		run.cap = cur;
		const k = f(), fly = Math.max(140, 300 * k), walk = Math.max(160, Math.min(ms * 0.95, 400 * k));

		// Pokémon that stay: slide along a row, travel between rows
		const entering = new Set(ap.enter.map(function (x) { return x.slot; }));
		cur.slots.forEach(function (r, key) {
			const o = before.slots.get(key);
			if (!o || entering.has(key)) return;
			const dx = o.cx - r.cx, dy = o.cy - r.cy;
			if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(o.w - r.w) < 2) return;
			if (Math.abs(dy) > 3 || Math.abs(o.w - r.w) > 2) arrive(cur.slotEls.get(key), r, o, walk, 0, 1);
			else tween(cur.slotEls.get(key), [{ transform: "translateX(" + dx.toFixed(1) + "px)" }, { transform: "none" }], fly, { fill: "none" });
		});
		for (const x of ap.enter) {
			const el = cur.slotEls.get(x.slot), r = cur.slots.get(x.slot);
			if (!el || !r) continue;
			if (x.shown) tween(el, [{ transform: "scale(.9)", opacity: 0.4 }, { transform: "none", opacity: 1 }], Math.max(120, 200 * k), { fill: "none" });
			else arrive(el, r, at(before, x.from), fly, 0, 0.5);
		}
		for (const g of going) {
			const x = g.x;
			if (x.how === "ko") {
				put(g.node, g.r, 620 * k + 60);
				g.node.classList.add("fx-ko");
				tween(g.node, [{ opacity: 1, transform: "none" }, { opacity: 1, transform: "rotate(-5deg) scale(1.04)", offset: 0.22 }, { opacity: 0, transform: "translateY(" + (g.r.h * 0.22).toFixed(1) + "px) rotate(10deg) scale(.84)" }], 620 * k, { easing: "ease-in" });
				flash(g.r, "hit", 300 * k);
				chip(env.text("ko", x), g.r, "low", Math.max(700, 900 * k), "fx-chip-ko");
				if (x.n) number(g.r, x.n, 0);
			} else leave(g.node, g.r, at(cur, x.to), fly, 0);
		}
		for (const x of ap.evolve) {
			const el = cur.slotEls.get(x.slot), r = cur.slots.get(x.slot);
			if (!el || !r) continue;
			if (!x.shown) {
				const from = at(before, x.from);
				if (from) { if (oldForm.has(x.slot)) put(oldForm.get(x.slot), r, fly); arrive(el, r, from, fly, 0, 0.6); }
			}
			later(x.shown ? 0 : fly * 0.8, function () { flash(r, "evo", 460 * k); ring(r, 460 * k, "fx-ring-evo"); });
		}
		for (const x of ap.nums) {
			const r = cur.slots.get(x.slot), el = cur.slotEls.get(x.slot);
			if (!r) continue;
			flash(r, x.n < 0 ? "hit" : "heal", 320 * k);
			number(r, x.n, 0);
			const bar = el && el.querySelector(".slot-hp i");
			if (bar && oldBar.has(x.slot)) { const w = bar.style.width; bar.style.width = oldBar.get(x.slot); void bar.offsetWidth; bar.style.width = w; }
		}
		const chips = function (list, kind) {
			for (const x of list) {
				const r = cur.slots.get(x.slot) || before.slots.get(x.slot);
				if (!r) continue;
				const spot = box(r.x + r.w * 0.22, r.y + r.h * 0.8, r.w * 0.3, r.w * 0.3);
				x.added.forEach(function (a, i) {
					if (a.shown) return;
					const from = at(before, a.from);
					const c = env.chipEl(kind, a.card);
					put(c, spot, fly + i * 70 + 60);
					tween(c, from ? fromTo(box(from.cx, from.cy, spot.w, spot.h), spot, 0.9, 1) : [{ opacity: 0, transform: "scale(2)" }, { opacity: 1, transform: "none" }], fly, { delay: i * 70 });
				});
				x.removed.forEach(function (a, i) {
					const to = at(cur, a.to);
					const c = env.chipEl(kind, a.card);
					put(c, spot, fly + i * 70 + 60);
					tween(c, to ? toFrom(spot, box(to.cx, to.cy, spot.w, spot.h), 1, 0.2) : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-14px)" }], fly, { delay: i * 70 });
				});
				if (x.added.length) later(fly, function () { ring(r, 300 * k, kind === "energy" ? "fx-ring-en" : ""); });
			}
		};
		chips(ap.energy, "energy");
		chips(ap.tools, "tool");
		for (const x of ap.status) {
			const r = cur.slots.get(x.slot);
			if (r && x.added.length) chip(x.added.map(function (s) { return env.text("status", s); }).join(" "), r, "mid", Math.max(800, 1000 * k), "fx-chip-st");
		}
		for (const x of ap.notes) {
			const r = cur.slots.get(x.slot);
			if (r) { ring(r, 420 * k, ""); chip(env.text(x.key, x), r, "low", Math.max(900, 1100 * k), ""); }
		}
		if (ap.stadium) {
			if (oldStadium) leave(oldStadium.node, oldStadium.r, ap.stadium.gone ? at(cur, ap.stadium.gone.to) : null, fly, 0);
			const el = cur.zoneEls.stadium, r = cur.zones.stadium;
			if (ap.stadium.put && el && r) {
				if (ap.stadium.put.shown) tween(el, [{ transform: "scale(.9)", opacity: 0.4 }, { transform: "none", opacity: 1 }], Math.max(120, 200 * k), { fill: "none" });
				else arrive(el, r, at(before, ap.stadium.put.from), fly, 0, 0.5);
			}
		}
		// the human's hand: what stays slides over, what left flies to where it went, what came waits for its moment
		const landed = new Set();
		for (const x of ap.enter) landed.add(x.card.id);
		for (const x of ap.evolve) landed.add(x.card.id);
		for (const x of ap.energy.concat(ap.tools)) for (const a of x.added) landed.add(a.card.id);
		if (ap.stadium && ap.stadium.put) landed.add(ap.stadium.put.card.id);
		for (const g of outHand) {
			if (landed.has(g.x.card.id)) continue;                       // it is the thing that is arriving somewhere
			leave(g.node, g.r, at(cur, g.x.to), fly, 0);
		}
		const arriving = new Set(ap.handIn.map(function (x) { return x.card.id; }));
		cur.cards.forEach(function (r, id) {
			const o = before.cards.get(id);
			if (!o || arriving.has(id)) return;
			const dx = o.cx - r.cx;
			if (Math.abs(dx) >= 2 && Math.abs(dx) < cur.w) tween(cur.cardEls.get(id), [{ transform: "translateX(" + dx.toFixed(1) + "px)" }, { transform: "none" }], Math.max(120, 220 * k), { fill: "none" });
		});
		let n = 0;
		for (const x of ap.handIn) {
			const el = cur.cardEls.get(x.card.id), r = cur.cards.get(x.card.id);
			if (!el || !r) continue;
			if (x.beat != null) { hide(el); run.waiting.set(x.card.id, x); continue; }
			arrive(el, r, at(before, x.from) || at(cur, { zone: "deck", who: me }), fly, (n++) * 70 * k, 0.6);
		}
		for (const c of ap.counts) {
			const mine = c.who === me;
			if (c.deck) bump(cur, mine ? "myDeck" : "oppDeck");
			if (c.discard || c.lost) bump(cur, mine ? "myDiscard" : "oppDiscard");
			if (c.prizes) bump(cur, mine ? "myPrizes" : "oppPrizes");
			if (c.hand && !mine) bump(cur, "oppHand");
		}
	};

	const postBeat = function (b, ms, index) {
		const cap = run.cap || capture();
		const k = f(), fly = Math.max(140, 280 * k);
		const mine = b.who === me;
		if (b.t === "draw" || b.t === "prize") {
			const from = at(cap, { zone: b.t === "draw" ? "deck" : "prizes", who: b.who });
			if (mine) {
				let n = 0;
				for (const id of b.ids) {
					const x = run.waiting.get(id);
					if (!x) continue;
					run.waiting.delete(id);
					const live2 = capture();
					const el = live2.cardEls.get(id), r = live2.cards.get(id);
					if (el && r) arrive(el, r, from, fly, (n++) * BASE.drawEach * k, 0.7);
				}
			} else {
				const to = at(cap, { zone: "hand", who: b.who });
				if (from && to) for (let i = 0; i < Math.min(b.n, 5); i++) {
					const c = b.t === "draw" ? env.backEl() : div("fx-pip");
					const start = box(from.cx, from.cy, to.w, to.h);
					put(c, start, fly + i * BASE.drawEach * k + 60);
					tween(c, toFrom(start, to, 1, 0.3), fly, { delay: i * BASE.drawEach * k });
				}
				later(fly, function () { bump(cap, "oppHand"); });
			}
			if (b.t === "prize") bump(cap, mine ? "myPrizes" : "oppPrizes");
		} else if (b.t === "discard" || b.t === "reveal") {
			const from = at(cap, { zone: b.from || "hand", who: b.who }), to = at(cap, { zone: b.t === "discard" ? "discard" : b.to, who: b.who });
			const list = b.cards.slice(0, 4);
			const w = Math.min(cap.w * (b.t === "reveal" ? 0.26 : 0.2), b.t === "reveal" ? 120 : 92), h = w / RATIO;
			const y = Math.max(h / 2 + 8, cap.h * (b.t === "reveal" ? 0.33 : 0.3));
			list.forEach(function (card, i) {
				const spot = box(cap.w / 2 + (i - (list.length - 1) / 2) * (w + 8), y, w, h);
				const wrap = div("fx-show fx-show-sm");
				wrap.appendChild(env.cardEl(card, "small"));
				put(wrap, spot, ms + 60);
				const t = function (r, o) { return r ? { transform: "translate(" + (r.cx - spot.cx).toFixed(1) + "px," + (r.cy - spot.cy).toFixed(1) + "px) scale(" + Math.max(0.1, r.h / spot.h).toFixed(3) + ")", opacity: o } : { transform: "scale(.6)", opacity: 0 }; };
				tween(wrap, [Object.assign(t(from, 0.3), { easing: IN }), { transform: "none", opacity: 1, offset: 0.24 }, { transform: "none", opacity: 1, offset: 0.74, easing: OUT }, t(to, 0.15)], ms, { delay: i * 40, easing: "linear" });
			});
			const label = env.text(b.t, b);
			if (label && list.length) {
				const c = div("fx-chip fx-tag", label);
				put(c, { x: cap.w / 2, y: y - h / 2 - 4 }, Math.round(ms * 0.75));
				tween(c, [{ opacity: 0, transform: "translate(-50%, -80%)" }, { opacity: 1, transform: "translate(-50%, -100%)", offset: 0.3 }, { opacity: 1, transform: "translate(-50%, -100%)", offset: 0.9 }, { opacity: 0, transform: "translate(-50%, -100%)" }], Math.round(ms * 0.75), { easing: "linear" });
			}
		} else if (b.t === "banner") {
			const z = cap.zones.mid || box(cap.w / 2, cap.h / 2, cap.w, 30);
			const n = div("fx-banner " + (mine ? "mine" : "theirs"), env.text("banner", b));
			put(n, { x: 0, y: z.cy, w: cap.w }, ms + 260);
			const dx = mine ? -36 : 36;
			tween(n, [{ opacity: 0, transform: "translate(" + dx + "px, -50%)", easing: "ease-out" }, { opacity: 1, transform: "translate(0, -50%)", offset: 0.2 }, { opacity: 1, transform: "translate(0, -50%)", offset: 0.8, easing: "ease-in" }, { opacity: 0, transform: "translate(" + (-dx) + "px, -50%)" }], ms + 240, { easing: "linear" });
		}
		void index;
	};

	// ---- running, skipping, tidying up
	const release = function () {
		if (!run || run.released) return;
		run.released = true;
		env.board.classList.remove("fx-busy");
		const done = run.hooks.done;
		if (done) done();
	};
	const tidy = function () {
		timers.forEach(function (id) { clearTimeout(id); }); timers.clear();
		serial++;
		Array.from(live).forEach(function (a) { try { a.cancel(); } catch (e) { /* gone already */ } }); live.clear();
		Array.from(nodes).forEach(drop);
		Array.from(hidden).forEach(unhide);
	};
	// jump to the end: the table as it is now, nothing left over, and the game goes on
	const finish = function (quietly) {
		if (!run) { tidy(); return; }
		const r = run;
		if (quietly) r.released = true;                 // somebody else is already carrying the game on
		if (!r.painted) { r.painted = true; try { r.hooks.paint(); } catch (e) { /* the caller reports it */ } }
		tidy();
		env.board.classList.remove("fx-busy");
		release();
		run = null;
	};
	function fail(e) {
		if (env.onError) { try { env.onError(e); } catch (x) { /* nothing more to do */ } }
		finish();
	}
	// p: a plan; hooks: { paint(), done(), wait: "all" | "apply" | "none" }
	const play = function (p, hooks) {
		// A plan that is still holding the game when the next one comes was overtaken (this should not happen):
		// it is dropped without its "done", because whoever asked for the new one goes on from here.
		if (run) { const stale = !run.released; if (stale) run.painted = true; finish(stale); }
		tidy();
		const c = clock(p, me, env.speed ? env.speed() : 1);
		run = { plan: p, hooks: hooks, clock: c, painted: false, released: false, waiting: new Map(), cap: null };
		const mine = run;
		env.board.classList.add("fx-busy");
		let t = 0;
		p.pre.forEach(function (b, i) { later(t, function () { preBeat(b, c.pre[i]); }); t += c.pre[i]; });
		const doApply = function () { if (run === mine && !mine.painted) applyPart(p, c.apply); };
		later(t, doApply);
		const tApplied = t + c.apply;
		t = tApplied;
		p.post.forEach(function (b, i) { later(t, function () { postBeat(b, c.post[i], i); }); t += c.post[i]; });
		const tEnd = t;
		const tFree = hooks.wait === "none" ? (p.pre.length ? tApplied - c.apply + 20 : 0) : (hooks.wait === "apply" ? tApplied : tEnd);
		later(tFree, release);
		later(tEnd + 1400, function () { if (run === mine) { tidy(); run = null; } });
		if (tFree === 0 && !p.pre.length) {
			// nothing to wait for: put the table right at once (the player keeps tapping), the rest plays on top of it
			try { doApply(); release(); } catch (e) { fail(e); }
		}
		return c;
	};
	return {
		play: play,
		skip: function () { if (run && !run.released) { finish(); return true; } return false; },
		clear: function () { const r = run; run = null; tidy(); if (r && !r.released) { r.released = true; env.board.classList.remove("fx-busy"); } },
		busy: function () { return !!(run && !run.released); },
		active: function () { return !!run || nodes.size > 0; },
	};
}

return { lite: lite, plan: plan, clock: clock, create: create, BASE: BASE, CAP: CAP };
});
