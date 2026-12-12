// 牌桌 · deck guides: what a deck is about. For every deck: the plan of its archetype (one sentence, opening, middle,
// end, what to watch out for), its core Pokémon with the figures from the cards, a note for every card, and a place
// for the player's own notes.
// The first half needs no page (Node can test it, the build uses it): reading a deck list, finding its archetype,
// putting the guide together. The second half draws the block on the deck page.
// Where the words come from: guides.json, made by tools/build/build_guides.js from data/guides. A sentence of a plan
// is shown only when every card and every attack or Ability it names is in the deck at hand; a card without a
// written note gets its own text from the card data.
// The guides are written in Chinese, against the Chinese names of the cards: whatever the language, a deck is read
// and its archetype found with the cards' Chinese words. In English and Japanese what is shown is: the archetype's
// name and the one sentence about it (translated, in lang-xx.js under "guide"), the Pokémon it is built around with
// the figures from the cards, a plan put together from the list itself (lines of evolution, Energy, which cards
// find, speed up, switch ...), and for every card its own text in that language with the label of what it is there
// for. The longer written notes exist in Chinese only.
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGGuide = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const ENERGY = { R: T("火"), W: T("水"), G: T("草"), L: T("雷"), P: T("超"), F: T("斗"), D: T("恶"), M: T("钢"), N: T("龙"), C: T("无"), Y: T("妖") };
const STAGE = { "Basic": T("基础宝可梦"), "Stage 1": T("1 阶进化"), "Stage 2": T("2 阶进化"), "VSTAR": T("VSTAR（由宝可梦V 进化）") };
const SECTIONS = [["open", T("开局")], ["mid", T("中盘")], ["end", T("收尾")], ["risk", T("要小心")]];
const TYPE_LABEL = { Item: T("物品"), Supporter: T("支援者"), Tool: T("宝可梦道具"), Stadium: T("竞技场"), "Special Energy": T("特殊能量"), "Basic Energy": T("基本能量"), Pokemon: T("宝可梦") };
const TYPE_ORDER = { Pokemon: 0, Supporter: 1, Item: 2, Tool: 3, Stadium: 4, "Special Energy": 5, "Basic Energy": 6 };

// A cost the way the notes say it: 火超 / 1 个任意能量 / 3 个任意能量 / 1 个超能量 / 不用能量
function costText(cost) {
	const all = String(cost || "").split("");
	if (!all.length) return T("不用能量");
	if (all.every(function (c) { return c === all[0]; })) {
		if (all[0] === "C") return T("{0} 个任意能量", all.length);
		if (all.length === 1) return T("1 个{0}能量", ENERGY[all[0]] || all[0]);
	}
	return all.map(function (c) { return ENERGY[c] || c; }).join(T("¦费用里几种能量之间"));     // 火超 in Chinese; a space or a dot between the words elsewhere
}
function clean(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
function isPokemon(c) { return !!c && c.card_type === "Pokemon"; }
function isEnergy(c) { return !!c && String(c.card_type).indexOf("Energy") >= 0; }
// which written note belongs to a Pokémon: the names of its Abilities and attacks, in the order of the card
function movesKey(c) {
	return (c.abilities || []).map(function (a) { return a.name; }).join("/") + "|" + (c.attacks || []).map(function (a) { return a.name; }).join("/");
}
// two entries of a list are the same card when this is the same (a deck may hold one card in several printings)
function sameKey(c) {
	if (!isPokemon(c)) return c.card_type + ":" + c.name;
	return "P:" + c.name + ":" + c.hp + ":" + movesKey(c) + ":" + (c.attacks || []).map(function (a) { return a.cost + "=" + a.damage; }).join("/");
}
// as the engine counts them (CardData.get_prize_count)
function prizesOf(c) { return c.mechanic === "VMAX" ? 3 : (c.mechanic === "ex" || c.mechanic === "V" || c.mechanic === "VSTAR" ? 2 : 1); }
function isAceSpec(c) { return c.mechanic === "ACE SPEC" || c.rarity === "ACE" || (Array.isArray(c.is_tags) && c.is_tags.indexOf("ACE SPEC") >= 0); }
function attackLine(a) {
	return T("「{0}」（{1}）{2}", a.name, costText(a.cost), clean(a.damage) || "").replace(/\s+$/, "");      // (no damage: nothing after the cost, in any language)
}
function damageNumber(a) { const m = /\d+/.exec(String(a.damage || "")); return m ? Number(m[0]) : 0; }
function create(core, data) {
	data = data && typeof data === "object" ? data : {};
	const PK = data.pk && typeof data.pk === "object" ? data.pk : {};            // name -> [[moves key, role, text], ...]
	const TR = data.tr && typeof data.tr === "object" ? data.tr : {};            // name -> [role, text]
	const ARCH = data.arch && typeof data.arch === "object" ? data.arch : {};    // key -> archetype
	const COMMON = new Set(Array.isArray(data.common) ? data.common : []);        // trainers that very many decks carry
	const has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
	// the language what is said comes out in, and what the guides are in it (null in Chinese: they are written in it)
	const LANG = core.cardLang && core.cardLang !== "zh" ? core.cardLang : "zh";
	const WORDS = LANG !== "zh" && typeof T === "function" && T.pack && T.pack.guide ? T.pack.guide : null;
	// a card with its Chinese words (what the guides are written against), and as the screen shows it
	const zhOf = function (uid) { return core.zhCard ? core.zhCard(uid) : core.card(uid); };
	const shownOf = function (uid) { return core.card(uid); };
	// a Chinese name as the screen shows it (for names that go into a line with other words)
	const nm = function (name) { return LANG === "zh" || !core.zhText ? name : core.zhText(name); };
	const roleShown = function (role) { return WORDS && has(WORDS.roles, role) ? WORDS.roles[role] : role; };
	const archShown = function (name) { return WORDS && has(WORDS.names, name) ? WORDS.names[name] : nm(name); };

	// ---- one card
	function written(c) {
		if (!c) return null;
		if (isPokemon(c)) {
			const list = has(PK, c.name) ? PK[c.name] : null;
			if (!list) return null;
			const k = movesKey(c);
			for (const n of list) if (n[0] === k) return [n[1], n[2]];
			return null;
		}
		return has(TR, c.name) ? TR[c.name] : null;
	}
	// what the card says itself, for cards nobody wrote a note for (sc: the card as the screen shows it)
	function ownWords(c, nextStage, sc) {
		sc = sc || c;
		if (!isPokemon(c)) return { role: TYPE_LABEL[c.card_type] || "", text: c.card_type === "Basic Energy" ? "" : clean(LANG === "zh" ? (core.zhText ? core.zhText(c.description) : c.description) : sc.description), pre: false };
		const parts = [];
		// (a card's text in another language ends with that language's full stop)
		const done = LANG === "zh" ? /[。！？）]$/ : /[。！？）.!?)]$/;
		const end = function (t) { t = clean(t); return done.test(t) ? t : T("{0}。", t); };
		if (nextStage) parts.push(T("进化成 {0} 之前的形态。", nextStage));
		for (const a of sc.abilities || []) parts.push(end(T("特性「{0}」：{1}", a.name, clean(a.text))));
		const atk = sc.attacks || [];
		if (nextStage && !(sc.abilities || []).length) {
			if (atk.length) parts.push(T("招式{0}。", atk.map(attackLine).join(T("、"))));
		} else {
			for (const a of atk) parts.push(end(T("招式{0}{1}", attackLine(a), clean(a.text) ? T("：{0}", clean(a.text)) : "")));
		}
		return { role: nextStage ? T("进化前") : T("宝可梦"), text: LANG === "en" ? parts.join(" ").replace(/ {2,}/g, " ").trim() : parts.join(""), pre: !!nextStage };
	}
	// { role, text, hand, pre }: hand - somebody wrote a note for this card; pre - it is only a stage on the way.
	// In another language the written note itself is not shown (it is Chinese): its label is, with the card's own text.
	function noteOf(c, nextStage, sc) {
		const w = written(c);
		if (w && LANG === "zh") return { role: w[0], text: w[1], hand: true, pre: w[0] === Z("进化前") };
		const o = ownWords(c, nextStage, sc);
		if (w) return { role: roleShown(w[0]), text: o.text, hand: true, pre: w[0] === Z("进化前") };
		return { role: o.role, text: o.text, hand: false, pre: o.pre };
	}

	// the stage a Pokémon evolves from, by the names shown, over all cards (for lists that leave a stage out)
	let stageBefore = null;
	const shown = function (n) { return (core.zhDict && core.zhDict[n]) || n; };          // the Chinese name of a card the engine has under its English one
	function before(name) {
		if (!stageBefore) {
			stageBefore = Object.create(null);
			for (const uid of core.searchCards("", null)) {
				const c = zhOf(uid);
				if (c && isPokemon(c) && c.evolves_from && !stageBefore[c.name]) stageBefore[c.name] = shown(c.evolves_from);
			}
		}
		return stageBefore[name] || "";
	}
	// the name in the list that this Pokémon evolves from: the stage before it, or the one before that
	function cameFrom(c, names) {
		if (!c.evolves_from) return "";
		const direct = shown(c.evolves_from);
		if (names[direct]) return direct;
		const earlier = before(direct);
		return earlier && names[earlier] ? earlier : "";
	}

	// ---- a deck list
	function read(deck) {
		const list = [], at = Object.create(null);
		for (const e of (deck && deck.cards) || []) {
			if (!e) continue;
			const uid = core.uidOf(e), c = zhOf(uid), n = Math.max(0, Math.floor(Number(e.count)) || 0);
			if (!c || !n) continue;
			const k = sameKey(c);
			if (at[k]) { at[k].count += n; continue; }
			at[k] = { uid: uid, card: c, name: c.name, count: n, type: c.card_type, entry: e };
			list.push(at[k]);
		}
		const names = Object.create(null), moves = Object.create(null);
		let pokemon = 0, trainer = 0, energy = 0;
		for (const x of list) {
			names[x.name] = (names[x.name] || 0) + x.count;
			if (isPokemon(x.card)) {
				pokemon += x.count;
				for (const a of x.card.abilities || []) moves[a.name] = true;
				for (const a of x.card.attacks || []) moves[a.name] = true;
			} else if (isEnergy(x.card)) energy += x.count; else trainer += x.count;
		}
		// who evolves into whom, inside this list
		const next = Object.create(null);
		for (const x of list) {
			if (!isPokemon(x.card)) continue;
			const from = cameFrom(x.card, names);
			if (from && from !== x.name && !next[from]) next[from] = x.name;
		}
		return { list: list, names: names, moves: moves, next: next, pokemon: pokemon, trainer: trainer, energy: energy, total: pokemon + trainer + energy };
	}
	// a sentence of a plan: [text, card names it speaks of, attacks and Abilities it speaks of]
	function fits(seg, r) {
		for (const n of seg[1] || []) if (!r.names[n]) return false;
		for (const m of seg[2] || []) if (!r.moves[m]) return false;
		return true;
	}
	// the sentences of a part that fit this list (the first one only: for the one sentence about the deck)
	function said(segs, r, firstOnly) {
		const out = [];
		for (const s of segs || []) if (fits(s, r)) { out.push(s[0]); if (firstOnly) break; }
		return firstOnly ? (out[0] || "") : out;
	}

	// ---- which archetype
	// An archetype is there when the list has all the cards of its "need" (each at least as often as it says) and,
	// if it names any, one of its "any". The main one: the lowest "order" (a deck somebody built comes before the
	// general plan of its Pokémon, a side package comes last), then the most copies of its first anchor, then the
	// most copies of all its anchors.
	function recognise(r) {
		const found = [];
		const there = function (n) { return (r.names[n[0]] || 0) >= n[1]; };
		for (const key of Object.keys(ARCH)) {
			const a = ARCH[key];
			const all = a.need || [], one = a.any || [];
			if (!all.length && !one.length) continue;
			if (!all.every(there) || (one.length && !one.some(there))) continue;
			if (!said(a.core, r, true)) continue;                                // nothing to say about this very list
			let weight = 0;
			for (const n of a.anchors || []) weight += r.names[n] || 0;
			found.push({ key: key, order: a.order != null ? a.order : (a.side ? 10 : 0), first: r.names[(a.anchors || [])[0]] || 0, weight: weight });
		}
		found.sort(function (x, y) { return x.order - y.order || y.first - x.first || y.weight - x.weight || (x.key < y.key ? -1 : 1); });
		// one plan per main Pokémon: of two archetypes around the same first anchor only the better match stays
		const seen = Object.create(null), out = [];
		for (const f of found) {
			const first = (ARCH[f.key].anchors || [])[0] || f.key;
			if (seen[first]) continue;
			seen[first] = true;
			out.push(f.key);
			if (out.length >= 3) break;
		}
		return out;
	}

	// ---- the facts of one Pokémon, straight from the card
	function factsOf(c) {
		const head = [STAGE[c.stage] || String(c.stage || ""), c.energy_type === "C" ? T("无色") : T("{0}属性", ENERGY[c.energy_type] || ""), "HP " + c.hp];
		head.push(c.weakness_energy && ENERGY[c.weakness_energy] ? T("弱点{0}", ENERGY[c.weakness_energy]) : T("没有弱点"));
		head.push(Number(c.retreat_cost) > 0 ? T("撤退要 {0} 个能量", Number(c.retreat_cost)) : T("撤退不用能量"));
		const pr = prizesOf(c);
		if (pr > 1) head.push(T("被打倒时对手拿 {0} 张奖赏卡", pr));
		const moves = [];
		for (const a of c.abilities || []) moves.push(T("特性「{0}」", a.name));
		for (const a of c.attacks || []) moves.push(T("招式{0}", attackLine(a)));
		return { head: head.filter(Boolean).join(" · "), moves: moves };
	}
	// no archetype known: the Pokémon this list seems to be built around
	function guessCore(r) {
		const cand = [];
		for (const x of r.list) {
			const c = x.card;
			if (!isPokemon(c) || r.next[x.name]) continue;                      // last stage of its line only
			let dmg = 0;
			for (const a of c.attacks || []) dmg = Math.max(dmg, damageNumber(a));
			const score = x.count * 2 + (prizesOf(c) > 1 ? 3 : 0) + (c.stage === "Stage 2" || c.stage === "VSTAR" ? 2 : (c.stage === "Stage 1" ? 1 : 0)) + dmg / 60 + ((c.abilities || []).length ? 1 : 0);
			cand.push({ x: x, score: score, dmg: dmg });
		}
		cand.sort(function (a, b) { return b.score - a.score || (a.x.name < b.x.name ? -1 : 1); });
		return cand.slice(0, 3);
	}
	function lineOf(name, r) {
		// the names from the Basic up to this Pokémon, as far as they are in the list
		const chain = [name];
		const find = function (n) { for (const x of r.list) if (x.name === n && isPokemon(x.card)) return x.card; return null; };
		let cur = find(name), guard = 0;
		while (cur && guard++ < 4) {
			const from = cameFrom(cur, r.names);
			if (!from || chain.indexOf(from) >= 0) break;
			chain.unshift(from);
			cur = find(from);
		}
		return chain;
	}
	function energyLine(r) {
		const parts = [];
		for (const x of r.list) if (isEnergy(x.card)) parts.push(nm(x.name) + " ×" + x.count);
		return parts.join(T("、"));
	}
	const ROLE_GROUPS = [[T("找牌、抽牌"), /检索|抽牌|抽滤|找牌|找宝可梦|找支援者|找道具|找能量|补手牌|铺场/], [T("给能量提速"), /加速|能量引擎/], [T("换位"), /换位|帮撤退|撤走/], [T("把对手的宝可梦拉上来"), /拉人|赶人/], [T("从弃牌区拿回来"), /回收/]];
	function autoPlan(r, cores) {
		const plan = [];
		const lines = [];
		for (const c of cores) {
			const chain = lineOf(c.x.name, r);
			if (chain.length > 1) lines.push(chain.map(function (n) { return nm(n) + " ×" + r.names[n]; }).join(" → "));
		}
		if (lines.length) plan.push({ k: "line", label: T("进化线"), lines: lines.map(function (l) { return T("{0}。", l); }).concat([T("前面的形态要先在场上待过一个回合，才能进化。")]) });
		const need = Object.create(null);
		for (const c of cores) for (const a of c.x.card.attacks || []) for (const ch of String(a.cost || "")) if (ch !== "C") need[ch] = true;
		const el = energyLine(r);
		const needText = Object.keys(need).map(function (k) { return ENERGY[k] || k; }).join(T("、"));
		if (el || needText) plan.push({ k: "energy", label: T("能量"), lines: [needText ? T("主力的招式要用{0}能量。", needText) : T("主力的招式不挑能量的属性。"), el ? T("卡组里带了：{0}。", el) : T("卡组里没有能量卡。")] });
		for (const g of ROLE_GROUPS) {
			const names = [];
			for (const x of r.list) {
				if (isPokemon(x.card) && !written(x.card)) continue;
				const w = written(x.card);
				if (w && g[1].test(w[0]) && names.indexOf(x.name) < 0) names.push(x.name);
			}
			if (names.length) plan.push({ k: "role", label: g[0], lines: [T("{0}。", names.slice(0, 8).map(nm).join(T("、")) + (names.length > 8 ? T(" 等") : ""))] });
		}
		return plan;
	}

	// ---- the whole guide of a deck
	//   { known, title, one, also: [{name, one}], plan: [{k, label, lines: [sentence]}], core: [{uid, name, count, head, moves}],
	//     keys: [{uid, name, count, type, role, text, hand, ace}], rest: [the same], energy, counts }
	function guide(deck) {
		const r = read(deck);
		const archKeys = recognise(r);
		const out = { known: false, title: "", one: "", also: [], plan: [], core: [], keys: [], rest: [], energy: energyLine(r), counts: { pokemon: r.pokemon, trainer: r.trainer, energy: r.energy, total: r.total } };
		const byName = function (n) { for (const x of r.list) if (x.name === n) return x; return null; };
		const coreNames = [];
		const promote = Object.create(null);
		let primary = null;
		for (const k of archKeys) {
			const a = ARCH[k];
			const one = said(a.core, r, true);
			if (!one) continue;
			// in another language: the sentence as it is there (none: nothing is said rather than something in Chinese)
			const oneShown = LANG === "zh" ? one : (WORDS && has(WORDS.core, one) ? WORDS.core[one] : "");
			if (!primary) {
				primary = a;
				out.known = true;
				out.title = archShown(a.name);
				out.one = oneShown;
				if (LANG === "zh") for (const s of SECTIONS) { const lines = said(a[s[0]], r, false); if (lines.length) out.plan.push({ k: s[0], label: s[1], lines: lines }); }
				else out.partial = true;                                            // the written plan is Chinese: one from the list itself follows below
			} else if (oneShown) out.also.push({ name: archShown(a.name), one: oneShown });
			let room = a === primary ? 9 : 2;                                    // every anchor of the main plan, two of each other one
			for (const n of a.anchors || []) {
				if (!r.names[n] || coreNames.indexOf(n) >= 0) continue;
				if (r.next[n] && (a.anchors.indexOf(r.next[n]) >= 0 || coreNames.indexOf(r.next[n]) >= 0)) continue;   // a stage before one that is shown
				if (room-- > 0) coreNames.push(n);
			}
			for (const n of (a.anchors || []).concat(a.keys || [])) promote[n] = true;
		}
		if (out.also.length) out.title += T(" ＋ {0}", out.also.map(function (x) { return x.name; }).join(T(" ＋ ")));
		let cores;
		if (primary) {
			cores = [];
			for (const n of coreNames) for (const x of r.list) if (x.name === n && isPokemon(x.card)) cores.push(x);
			if (out.partial) out.plan = autoPlan(r, cores.slice(0, 3).map(function (x) { return { x: x }; }));
		} else {
			const guess = guessCore(r);
			cores = guess.map(function (g) { return g.x; });
			if (guess.length) {
				out.title = T("按卡表看");
				out.one = T("这副卡组没有对上现成的打法说明，下面是按卡表算出来的。主力看起来是{0}。", guess.map(function (g) {
					let best = null;
					for (const a of g.x.card.attacks || []) if (!best || damageNumber(a) > damageNumber(best)) best = a;
					const bestShown = best ? (shownOf(g.x.uid).attacks || [])[(g.x.card.attacks || []).indexOf(best)] || best : null;
					return nm(g.x.name) + (bestShown ? T("（招式{0}）", attackLine(bestShown)) : "");
				}).join(T("、")));
				out.plan = autoPlan(r, guess);
				for (const g of guess) promote[g.x.name] = true;
			} else if (r.total) {
				out.title = T("按卡表看");
				out.one = T("这副卡组里还没有宝可梦，说不出打法。");
			}
		}
		for (const x of cores.slice(0, 6)) {
			const f = factsOf(LANG === "zh" ? x.card : (shownOf(x.uid) || x.card));
			out.core.push({ uid: x.uid, name: x.name, count: x.count, head: f.head, moves: f.moves, entry: x.entry });
		}
		// every card, the ones that carry the plan first
		const rows = r.list.map(function (x, i) {
			const n = noteOf(x.card, r.next[x.name] || "", LANG === "zh" ? x.card : (shownOf(x.uid) || x.card));
			const ace = !isPokemon(x.card) && isAceSpec(x.card);
			const pre = isPokemon(x.card) && !!r.next[x.name];
			// what carries the plan: the Pokémon that are more than a stage on the way, the trainers this deck has of
			// its own (not the ones nearly every deck brings), and whatever the archetype names
			let key;
			if (x.type === "Basic Energy") key = false;
			else if (isPokemon(x.card)) key = !pre || (n.hand && !n.pre);
			else key = !!promote[x.name] || ace || !COMMON.has(x.name);
			let rank = promote[x.name] ? 0 : 1;
			const coreAt = coreNames.indexOf(x.name);
			return { uid: x.uid, name: x.name, count: x.count, type: x.type, role: n.role, text: n.text, hand: n.hand, ace: ace, key: key, entry: x.entry,
				sort: [key ? 0 : 1, rank, coreAt >= 0 ? coreAt : 99, TYPE_ORDER[x.type] == null ? 9 : TYPE_ORDER[x.type], pre ? 1 : 0, -x.count, i] };
		});
		rows.sort(function (a, b) { for (let i = 0; i < a.sort.length; i++) if (a.sort[i] !== b.sort[i]) return a.sort[i] - b.sort[i]; return 0; });
		for (const row of rows) { const k = row.key; delete row.sort; delete row.key; (k ? out.keys : out.rest).push(row); }
		return out;
	}

	return { guide: guide, read: read, noteOf: noteOf, written: written, recognise: recognise, archetypes: function () { return Object.keys(ARCH); } };
}

// ------------------------------------------------------------------ on the page
// App.guidePanel(deckId, { open(uid) }) -> the block at the top of a deck's page:
//   what the deck is about, its core Pokémon (tap: the card), opening / middle / end / what to watch out for,
//   every card with a note (folded; the fold stays as the player left it while the tool is open),
//   and the player's own notes, kept as they are typed.
function install(App) {
	const h = App.h, icon = App.icon;
	let core = null, G = null;
	let cardsOpen = false;                             // the fold of the card list, for every deck, until the tool is closed
	App.initGuide = function (c, data) { core = c; G = create(c, data); App.guide = G; };

	function cardRow(row, open) {
		const head = h("span", { class: "gc-head" }, h("b", { text: row.name }), h("i", { text: "×" + row.count }), row.role ? h("em", { text: row.role }) : null, row.ace ? h("em", { class: "ace", text: "ACE SPEC" }) : null);
		return h("li", null, h("button", { type: "button", class: "guide-card", "aria-label": T("{0}，看这张卡", row.name), onclick: function () { open(row.uid); } }, head, row.text ? h("span", { class: "gc-text", text: row.text }) : null));
	}
	function noteBox(deckId) {
		const box = h("div", { class: "guide-note" });
		const area = h("textarea", { class: "guide-note-text", rows: "2", maxlength: String(core.NOTE_MAX), "aria-label": T("我的笔记"), placeholder: T("写下自己的心得：哪几张牌要留，对上哪副牌怎么打，上次输在哪……") });
		const state = h("small", { class: "muted" });
		area.value = core.noteOf(deckId);
		let timer = 0, dirty = false;
		const count = function () { return Array.from(core.cleanNote(area.value)).length; };
		const tell = function (text) { state.textContent = text + (count() ? T(" · {0} / {1} 字", count(), core.NOTE_MAX) : ""); };
		const grow = function () { area.style.height = "auto"; area.style.height = Math.min(Math.max(area.scrollHeight + 2, 64), 420) + "px"; };
		const save = function () {
			if (timer) { clearTimeout(timer); timer = 0; }
			if (!dirty) return;
			dirty = false;
			if (core.setNote(deckId, area.value)) tell(count() ? T("已保存") : T("笔记是空的"));
			else { tell(T("没能保存")); App.toast(T("笔记没能保存：这台设备给网页的存储空间满了"), 3600, "bad"); }
		};
		area.addEventListener("input", function () {
			dirty = true;
			grow();
			tell(T("正在输入…"));
			if (timer) clearTimeout(timer);
			timer = setTimeout(save, 500);              // also runs when the page has been left in the meantime
		});
		area.addEventListener("blur", save);
		box.appendChild(h("div", { class: "guide-note-head" }, h("h3", { text: T("我的笔记") }), state));
		box.appendChild(area);
		tell(count() ? T("已保存") : T("自动保存，会跟着备份走"));
		setTimeout(grow, 0);                            // once it is on the page and has a width
		return box;
	}
	App.guidePanel = function (deckId, opts) {
		const open = opts && typeof opts.open === "function" ? opts.open : function () {};
		const deck = core.deckJson(deckId);
		const sec = h("section", { class: "panel guide", "data-deck": String(deckId) });
		if (!deck) return sec;
		const g = G.guide(deck);
		sec.appendChild(h("div", { class: "guide-head" }, h("h2", null, icon("book"), T("打法攻略")), g.title ? h("span", { class: "guide-arch", text: g.title }) : null));
		if (!g.counts.total) sec.appendChild(h("p", { class: "muted", text: T("这副卡组还是空的。放进牌以后，这里会说明它靠什么赢、每张牌做什么。") }));
		if (g.one) sec.appendChild(h("p", { class: "guide-one", text: g.one }));
		if (g.core.length) {
			const chips = h("div", { class: "guide-core" });
			for (const c of g.core) {
				chips.appendChild(h("button", { type: "button", class: "guide-chip", "aria-label": T("{0}，看这张卡", c.name), onclick: function () { open(c.uid); } },
					h("span", { class: "gc-head" }, h("b", { text: c.name }), h("i", { text: "×" + c.count })),
					h("small", { text: c.head }),
					c.moves.map(function (m) { return h("small", { class: "move", text: m }); })));
			}
			sec.appendChild(chips);
		}
		if (g.plan.length) {
			const plan = h("dl", { class: "guide-plan" });
			for (const p of g.plan) plan.appendChild(h("div", { class: "gp-" + p.k }, h("dt", { text: p.label }), h("dd", null, p.lines.map(function (t) { return h("p", { text: t }); }))));
			sec.appendChild(plan);
		}
		if (g.partial) sec.appendChild(h("p", { class: "muted small guide-partial", text: T("上面的打法是按卡表整理出来的。这种打法另有写好的开局、中盘、收尾说明，目前只有中文。") }));
		for (const a of g.also) sec.appendChild(h("p", { class: "guide-also" }, h("b", { text: T("这副还带了 {0}：", a.name) }), a.one));
		if (g.keys.length || g.rest.length) {
			const det = h("details", { class: "guide-cards" });
			if (cardsOpen) det.open = true;
			det.addEventListener("toggle", function () { cardsOpen = det.open; });
			det.appendChild(h("summary", null, h("b", { text: T("关键牌逐张讲") }), h("span", { class: "muted", text: T("{0} 种{1} · 点一张看卡", g.keys.length, g.rest.length ? T("，另有 {0} 种通用牌", g.rest.length) : "") })));
			if (g.keys.length) det.appendChild(h("ul", null, g.keys.map(function (r) { return cardRow(r, open); })));
			if (g.rest.length) {
				det.appendChild(h("h3", { text: T("通用牌、进化前的形态和基本能量") }));
				det.appendChild(h("ul", { class: "rest" }, g.rest.map(function (r) { return cardRow(r, open); })));
			}
			sec.appendChild(det);
		}
		sec.appendChild(noteBox(deckId));
		sec.appendChild(h("p", { class: "fine", text: g.known ? T("这份说明是按卡牌上的文字整理的：这副牌靠什么赢、每张牌做什么。它不是比赛环境分析，实战里要看对手随机应变。") : T("这份说明是按卡表和卡牌上的文字自动整理的，只说得出每张牌做什么，说不出完整的打法。") }));
		return sec;
	};
}
if (typeof window !== "undefined" && window.App) install(window.App);

const api = { create: create, costText: costText, movesKey: movesKey, sameKey: sameKey, prizesOf: prizesOf, isAceSpec: isAceSpec, attackLine: attackLine,
	SECTIONS: SECTIONS, ENERGY: ENERGY, STAGE: STAGE, TYPE_LABEL: TYPE_LABEL };
return api;
});
