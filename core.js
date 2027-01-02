// 牌桌 · core — everything that is not DOM: data pack, storage, decks, printings and the match controller
// that lets one human play against the ported AI. Runs in the browser and in Node (for tests).
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCG = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const VERSION = "2.1.0";
const STORE_PREFIX = "ptcgtable:v1:";
// pilot.js: the general play style for decks that have none of their own
const PilotLib = (typeof module === "object" && module.exports) ? require("./pilot.js") : (typeof self !== "undefined" ? self.PTCGPilot : null);
// cardfx.js: the effects of cards the rules engine does not implement, written by hand (the newest sets)
const CardFxLib = (typeof module === "object" && module.exports) ? require("./cardfx.js") : (typeof self !== "undefined" ? self.PTCGCardFx : null);
const USER_DECK_BASE = 9800000;           // ids of decks created in this app
// Card pictures are requested from the public dataset at exactly the revision the printings index (prints.json) was
// built from (meta.json: img_rev). The dataset renumbers the pictures of a collection when cards are added to it, so
// following its latest revision could put another card's picture on a card.
const IMG_REPO = "https://raw.githubusercontent.com/duanxr/PTCG-CHS-Datasets/";
function isDatasetBase(u) { return typeof u === "string" && u.indexOf(IMG_REPO) === 0 && /^[^\/\s]+\/$/.test(u.slice(IMG_REPO.length)); }

const RARITY_RANK = { UR: 100, BWR: 99, FUR: 98, SAR: 95, HR: 92, SSR: 90, CSR: 88, SR: 85, CHR: 80, AR: 78, S: 76,
	"★★★": 74, K: 72, A: 71, ACE: 70, PR: 60, RRR: 55, RR: 50, "★★": 45, R: 40, "★": 35,
	U: 30, "◆": 30, C: 20, "●": 20, "无标记": 10, "": 5 };
function rarityRank(r) {
	r = r || "";
	if (Object.prototype.hasOwnProperty.call(RARITY_RANK, r)) return RARITY_RANK[r];
	const m = /^(.*?)([★✦✧◇]+)$/.exec(r);
	if (m && Object.prototype.hasOwnProperty.call(RARITY_RANK, m[1])) {
		return RARITY_RANK[m[1]] + m[2].length + ("✦✧◇".includes(m[2][0]) ? 2 : 0);
	}
	return 8;
}

// ------------------------------------------------------------------ storage
function memoryStorage() {
	const m = new Map();
	return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
// A store for larger things than settings: texts under names (put / get / has / del / keys / clear, each answering
// with a promise). This one keeps them in memory: what the tests use, and what a page falls back on.
function memoryBlobs() {
	const m = new Map();
	return { persistent: false,
		put: (k, text) => { m.set(String(k), String(text)); return Promise.resolve(true); },
		get: (k) => Promise.resolve(m.has(String(k)) ? m.get(String(k)) : null),
		has: (k) => Promise.resolve(m.has(String(k))),
		del: (k) => Promise.resolve(m.delete(String(k))),
		keys: () => Promise.resolve(Array.from(m.keys())),
		clear: () => { m.clear(); return Promise.resolve(true); } };
}
function Store(backend) {
	let ok = true;
	let be = backend;
	try { be.setItem(STORE_PREFIX + "probe", "1"); be.removeItem(STORE_PREFIX + "probe"); } catch (e) { be = memoryStorage(); ok = false; }
	return {
		persistent: ok,
		get(key, fallback) {
			try { const raw = be.getItem(STORE_PREFIX + key); return raw == null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
		},
		set(key, value) {
			try { be.setItem(STORE_PREFIX + key, JSON.stringify(value)); return true; } catch (e) { return false; }
		},
		remove(key) { try { be.removeItem(STORE_PREFIX + key); } catch (e) { /* ignore */ } },
	};
}

// ------------------------------------------------------------------ app core
function create(opts) {
	const GD = opts.GD;
	const data = opts.data;                     // { cards, decks, prints, meta, files }
	const store = Store(opts.storage || memoryStorage());
	const blobs = opts.blobs || memoryBlobs();
	const C = GD.C;
	const core = { VERSION, GD, store, data };

	// ---- virtual files for the engine's CardDatabase
	const CARD_DIR = "res://data/bundled_user/cards/";
	const DECK_DIR = "res://data/bundled_user/decks/";
	const cardIds = Object.keys(data.cards);
	const deckIds = Object.keys(data.decks);
	const extraFiles = data.files || {};
	const manifest = cardIds.map((u) => CARD_DIR + u + ".json").concat(deckIds.map((d) => DECK_DIR + d + ".json")).join("\n") + "\n";
	const misses = new Set();
	function fileOf(p) {
		if (p.startsWith(CARD_DIR) && p.endsWith(".json")) {
			const c = data.cards[p.slice(CARD_DIR.length, -5)];
			return c ? JSON.stringify(c) : null;
		}
		if (p.startsWith(DECK_DIR) && p.endsWith(".json")) {
			const d = data.decks[p.slice(DECK_DIR.length, -5)];
			return d ? JSON.stringify(d) : null;
		}
		if (p === "res://data/bundled_user/_manifest.txt") return manifest;
		if (p === "res://data/bundled_user/_seed_content_sha256.txt") return "ptcgtable-" + VERSION;
		if (Object.prototype.hasOwnProperty.call(extraFiles, p)) return extraFiles[p];
		return null;
	}
	const provider = {
		has(p) { if (!p.startsWith("res://")) return false; const ok = fileOf(p) !== null; if (!ok) misses.add(p); return ok; },
		read(p) { if (!p.startsWith("res://")) return null; const v = fileOf(p); if (v === null) misses.add(p); return v; },
		list(dir) {
			const d = dir.endsWith("/") ? dir : dir + "/";
			if (d === CARD_DIR) return { files: cardIds.map((u) => u + ".json"), dirs: [] };
			if (d === DECK_DIR) return { files: deckIds.map((u) => u + ".json"), dirs: [] };
			if (d === "res://data/bundled_user/") return { files: ["_manifest.txt"], dirs: ["cards", "decks"] };
			return null;
		},
		dirExists(dir) { const d = dir.endsWith("/") ? dir : dir + "/"; return d === CARD_DIR || d === DECK_DIR || d === "res://data/bundled_user/" || d === "res://data/"; },
	};
	core.vfsMisses = misses;

	// ---- boot the engine
	GD.vfs.provider = provider;
	GD.config.print = GD.config.print || function () {};
	GD.OS.features = new Set(["pc", "release", "template"]);     // plain desktop paths; persistence is handled here
	GD.OS.get_name = GD.OS.$get_name = function () { return "Linux"; };
	// ---- cards of an earlier version that are no longer cards of their own (1.12.0)
	// The official card list has a wrong attack cost or damage on a printing here and there, and versions up to
	// 1.11.0 took a few such printings for cards of their own. meta.gone (data/gone.json) names the card each one
	// really is. A deck made with one of them gets the real card in its place - shown with the picture it had, which
	// is one of the real card's printings now - and an entry whose card the data pack has put right since is
	// brought up to date. Done when the app starts, for the decks kept in this browser, and when a backup is read.
	const GONE = data.meta && data.meta.gone && typeof data.meta.gone === "object" ? data.meta.gone : {};
	function entryOf(uid, count) {
		const c = data.cards[uid];
		return { set_code: c.set_code, card_index: c.card_index, count, name: c.name, name_en: c.name_en || "", card_type: c.card_type, effect_id: c.effect_id || "" };
	}
	// deck.cards is changed in place. -> null when nothing was, or { card: [{ from, n }, ...] }: for each card that
	// took the place of another, the entries its copies come from, in the order of the deck (its own entry included)
	function replaceGone(deck) {
		if (!deck || !Array.isArray(deck.cards)) return null;
		const out = [], at = Object.create(null), src = Object.create(null), took = Object.create(null);
		let touched = false;
		for (const e of deck.cards) {
			const from = e && typeof e.set_code === "string" && typeof e.card_index === "string" ? e.set_code + "_" + e.card_index : "";
			const to = from && Object.prototype.hasOwnProperty.call(GONE, from) && data.cards[String(GONE[from])] ? String(GONE[from]) : from;
			const c = to ? data.cards[to] : null;
			if (!c) { out.push(e); continue; }                       // not a card of this data pack: left as it is
			const n = Math.max(0, Math.floor(Number(e.count)) || 0);
			if (to !== from) { took[to] = true; touched = true; }
			(src[to] = src[to] || []).push({ from: from, n: n });
			if (at[to] !== undefined) { out[at[to]].count += n; touched = true; continue; }
			at[to] = out.length;
			if (to !== from || String(e.effect_id || "") !== String(c.effect_id || "")) { out.push(entryOf(to, n)); touched = true; }
			else out.push(e);
		}
		if (!touched) return null;
		deck.cards = out;
		if (typeof deck.total_cards === "number") deck.total_cards = out.reduce((t, e) => t + (Number(e && e.count) || 0), 0);
		const moves = Object.create(null);
		for (const to of Object.keys(took)) moves[to] = src[to];
		return moves;
	}
	// the printing a card that is gone was named after (and shown with), among the printings of the card it is now
	function printNamedAfter(uid, was) {
		const P = data.prints, ref = P && P.cards ? P.cards[uid] : null;
		if (!ref) return null;
		const k = was.indexOf("_"), code = was.slice(0, k), num = was.slice(k + 1).split("-")[0];
		for (const p of P.groups[ref[0]] || []) {
			const col = P.collections[String(p[0])];
			if (col && col[0] === code && String(p[2]).split("/")[0].trim() === num) return [p[0], p[1]];
		}
		return null;
	}
	// mine: the printings picked for the cards of one deck ({ card: [[product, number] or null, ...] }), changed in
	// place after replaceGone() returned `moves` for that deck: every copy keeps the picture it had
	function moveGoneSkins(mine, moves) {
		for (const to of Object.keys(moves)) {
			const refs = [];
			for (const part of moves[to]) {
				const had = Array.isArray(mine[part.from]) ? mine[part.from] : [];
				const face = part.from === to ? null : printNamedAfter(to, part.from);
				for (let i = 0; i < part.n; i++) refs.push(Array.isArray(had[i]) ? had[i] : face);
			}
			for (const part of moves[to]) if (part.from !== to) delete mine[part.from];
			if (refs.some(Boolean)) mine[to] = refs; else delete mine[to];
		}
	}
	const userDecks = store.get("userdecks", {});
	const goneMoves = Object.create(null);                         // deck -> what replaceGone() did to it (the printings follow below)
	{
		let changed = false;
		for (const id of Object.keys(userDecks)) {
			const moves = replaceGone(userDecks[id]);
			if (!moves) continue;
			changed = true;
			if (Object.keys(moves).length) goneMoves[id] = moves;
		}
		if (changed) store.set("userdecks", userDecks);
	}
	for (const id of Object.keys(userDecks)) GD.vfs.write("user://decks/" + id + ".json", JSON.stringify(userDecks[id]));
	GD.bootAutoloads();
	const db = GD.S.CardDatabase;
	core.db = db;

	// ------------------------------------------------------------ a guard on the engine
	// When the engine works out how the computer could pay for a retreat it lists every subset of the energy cards
	// attached to the Active Pokémon. That doubles with every card; from about twenty attached cards on it would
	// freeze the page. Ten cards to choose from are always enough to pay a retreat cost.
	const energySubsets = C.AILegalActionBuilder.prototype._collect_energy_subsets;
	C.AILegalActionBuilder.prototype._collect_energy_subsets = function (cards, index, current, results) {
		if (index === 0 && cards && cards.length > 10) cards = Array.from(cards).slice(0, 10);
		return energySubsets.call(this, cards, index, current, results);
	};

	// ------------------------------------------------------------ cards added from the official card list
	// Entries marked "auto" were not written by the engine's authors. tools/cards made them from the official
	// Simplified-Chinese card list: a Pokémon whose attacks have no text needs nothing more than its numbers; one
	// whose attack text reads like that of a card the engine implements gets a copy of that card's effect with its
	// own numbers in it ("fx": which card to copy from, and which fields to set). The engine looks effects up by
	// attack name, which would be wrong for these cards, so they are registered here instead.
	const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
	core.cloneEffect = function (fx) {
		const o = Object.create(Object.getPrototypeOf(fx));
		for (const k of Object.keys(fx)) {
			const v = fx[k];
			o[k] = v && typeof v === "object" && (Array.isArray(v) || GD.isDict(v)) && typeof v.$duplicate === "function" ? v.$duplicate(true) : v;
		}
		// what every effect object keeps for itself
		o._attack_interaction_context = GD.dict(); o._ucis_registration_ids = []; o._ucis_last_diagnostic = GD.dict(); o._ucis_last_error = "";
		return o;
	};
	// A handful of effects the engine has no class for, written here in the engine's own manner (each is a small
	// variation of a class of the engine, which it extends). They serve cards of the official beginner products.
	let ownEffects = null;
	function own() {
		if (ownEffects) return ownEffects;
		// lang: off - these classes speak like the engine (in Chinese); what they say is put into the language in use where it is shown
		// "Flip a coin until you get tails. This attack does N more damage for each heads." The engine's class for
		// one flip adds its bonus the same way.
		class FlipUntilTailsBonus extends C.AttackCoinFlipBonusDamage {
			execute_attack(attacker, defender, attack_index, state) {
				if (!defender || !this.applies_to_attack_index(attack_index)) return;
				defender.damage_counters += this.coin_flipper.flip_until_tails() * this.bonus_damage;
			}
			get_description() { return "抛掷硬币直到出现反面，追加造成正面次数×" + this.bonus_damage + "伤害。"; }
		}
		// "Flip a coin. If heads, draw A cards. If tails, draw B cards." (a Supporter)
		class CoinDraw extends C.EffectDrawCards {
			_init(heads = 4, tails = 2, flipper = null) {
				super._init(heads, false);
				this.heads_count = heads; this.tails_count = tails;
				this.coin_flipper = flipper || new C.CoinFlipper();
			}
			execute(card, targets, state) {
				this.draw_count = this.coin_flipper.flip() ? this.heads_count : this.tails_count;
				return super.execute(card, targets, state);
			}
			get_description() { return "抛掷1次硬币。正面抽" + this.heads_count + "张，反面抽" + this.tails_count + "张。"; }
		}
		// "Heal N damage from your Active Pokémon." (a Supporter)
		class HealActive extends C.BaseEffect {
			_init(amount = 70) { super._init(); this.amount = amount; }
			can_execute(card, state) { const a = state.players[card.owner_index].active_pokemon; return !!a && a.damage_counters > 0; }
			execute(card, targets, state) { const a = state.players[card.owner_index].active_pokemon; if (a) a.heal(this.amount, state); }
			get_description() { return "回复自己的战斗宝可梦「" + this.amount + "」HP。"; }
		}
		// "Flip a coin. If heads, search your deck for a Pokémon, reveal it and put it into your hand." The engine's
		// Capturing Aroma flips first and then offers the search; this does the same with one outcome instead of two.
		class CoinSearchPokemon extends C.EffectCapturingAroma {
			_init(flipper = null, label = "精灵球") { super._init(flipper); this.label = label; }
			build_ucis_interaction_steps_spec_steps(card, state) {
				const player = state.players[card.owner_index];
				this._pending_flip_heads = this.coin_flipper.flip();
				this._has_pending_flip = true;
				const items = this._pending_flip_heads ? Array.from(player.deck).filter((c) => c.card_data && c.card_data.is_pokemon()) : [];
				const result = this._pending_flip_heads ? "正面，选择1张宝可梦" : "反面，没有效果";
				if (!items.length) {
					return [GD.dict([["id", "flip_result"], ["title", this.label + "投币结果：" + result + (this._pending_flip_heads ? "\n牌库中没有宝可梦" : "")], ["items", [true]], ["labels", ["继续"]],
						["min_select", 1], ["max_select", 1], ["allow_cancel", false], ["wait_for_coin_animation", true], ["ucis_context_name", "ACTIVATE"], ["ucis_option_type_name", "YES"]])];
				}
				const step = this.build_full_library_search_step("searched_pokemon", this.label + "投币结果：" + result, player.deck, items, C.BaseEffect.VISIBLE_SCOPE_OWN_FULL_DECK, 1, 1, GD.dict([["allow_cancel", false]]));
				step.$set("wait_for_coin_animation", true);
				return [step];
			}
			execute(card, targets, state) {
				const player = state.players[card.owner_index];
				if (!this._has_pending_flip) { this._pending_flip_heads = this.coin_flipper.flip(); this._has_pending_flip = true; }
				const heads = this._pending_flip_heads;
				this._has_pending_flip = false;
				if (!heads) return;
				const picked = Array.from(this.get_interaction_context(targets).$get("searched_pokemon", []) || []);
				const found = picked.find((c) => c instanceof C.CardInstance && player.deck.indexOf(c) >= 0 && c.card_data && c.card_data.is_pokemon());
				if (found) this._move_public_cards_to_hand_with_log(state, card.owner_index, [found], card, "trainer", "search_to_hand", ["宝可梦"]);
				player.shuffle_deck();
			}
			get_description() { return "抛掷1次硬币如果为正面，则选择自己牌库中的1张宝可梦，在给对手看过之后，加入手牌。并重洗牌库。"; }
		}
		// lang: on
		ownEffects = { FlipUntilTailsBonus: FlipUntilTailsBonus, CoinDraw: CoinDraw, HealActive: HealActive, CoinSearchPokemon: CoinSearchPokemon };
		// the classes of cardfx.js (their names begin with Pz)
		if (cardFx) Object.assign(ownEffects, cardFx.classes);
		return ownEffects;
	}
	// The hand-written effects, and the few hooks they need the engine to have (cardfx.js: install). Set up once,
	// before any table exists.
	const cardFx = CardFxLib ? CardFxLib.create(GD, C) : null;
	if (cardFx) cardFx.install();
	core.cardFx = cardFx;
	// ["class name", [arguments]] -> an effect object; "$coin" stands for the table's coin, "$proc" for its effect processor
	core.makeEffect = function (spec, processor) {
		const K = C[spec[0]] || own()[spec[0]];
		if (!K) throw new Error("no effect class " + spec[0]);
		return new K(...(spec[1] || []).map((a) => (a === "$coin" ? processor.coin_flipper : (a === "$proc" ? processor : a))));
	};
	const autoCards = Object.create(null);
	const autoTrainers = [];
	for (const uid of cardIds) {
		const c = data.cards[uid];
		if (!c || !c.auto) continue;
		if (c.card_type === "Pokemon") {
			autoCards[String(c.effect_id)] = c;
			// what a few of the written classes need the table to keep note of ("if this Pokémon was healed this turn")
			if (cardFx && c.fx && c.fx.a) for (const i of Object.keys(c.fx.a)) for (const spec of (c.fx.a[i].make || [])) cardFx.note(c.effect_id, spec);
		} else if (c.fx && c.fx.t) autoTrainers.push(c);
	}
	// A fossil is an Item that lies on the table as a Pokémon: that face of the card has to exist before a game begins
	if (cardFx) for (const c of autoTrainers) {
		if (c.fx.t[0] !== "PzFossil") continue;
		const cd = db.get_card(c.set_code, c.card_index);
		if (cd) cardFx.prepareFossil(cd, Number((c.fx.t[1] || [])[0]) || 60, String((c.fx.t[1] || [])[1] || ""));
	}
	// The engine takes a Pokémon for a Tera Pokémon when its data says so, and also when one of its attacks needs
	// three different types of energy. That holds for the cards the engine was written for, but not for every card
	// of the official list: two "Amazing" Pokémon of regulation mark D have such an attack and are not Tera Pokémon.
	// An added card goes by its data alone, which says what the official list says (tools/cards/candidates.py).
	const isTera = C.CardData.prototype.is_tera_pokemon;
	C.CardData.prototype.is_tera_pokemon = function () {
		if (!autoCards[String(this.effect_id)]) return isTera.call(this);
		return !!this.is_pokemon() && (String(this.ancient_trait) === "Tera" || String(this.mechanic) === "Tera" || !!this.has_tag("Tera") || !!this.has_tag("Terastal") || !!this.has_tag(Z("太晶")));
	};
	// trainer cards are registered once, when a table's effect processor is set up
	const registerAll = C.EffectRegistry.register_all;
	C.EffectRegistry.register_all = function (processor) {
		registerAll.call(this, processor);
		for (const c of autoTrainers) processor.register_effect(String(c.effect_id), core.makeEffect(c.fx.t, processor));
	};
	// "" for a card the engine's authors implemented; "plain" for an added card whose attacks have no text;
	// "wired" for an added Pokémon that got copies of effects; "trainer" for an added trainer card
	// "written": its effects (or some of them) are classes of cardfx.js, written after the card's text
	core.autoKind = function (uid) {
		const c = data.cards[uid];
		if (!c || !c.auto) return "";
		if (c.hand) return "written";
		return c.card_type !== "Pokemon" ? "trainer" : (c.fx ? "wired" : "plain");
	};
	const registerByName = C.EffectRegistry.register_pokemon_card;
	C.EffectRegistry.register_pokemon_card = function (processor, card) {
		const mine = card ? autoCards[String(card.effect_id)] : null;
		if (!mine) return registerByName.call(this, processor, card);
		const fx = mine.fx || {};
		const from = function (uid) {
			const c = data.cards[uid];
			const cd = c ? db.get_card(c.set_code, c.card_index) : null;
			if (!cd) return null;
			processor.register_pokemon_card(cd);
			const eid = String(processor._resolve_effect_id(cd.effect_id));
			return { atk: processor._attack_effect_registry.$has(eid) ? Array.from(processor._attack_effect_registry.$get(eid)) : [] };
		};
		for (const i of Object.keys(fx.a || {})) {
			const spec = fx.a[i];
			let copies;
			if (spec.make) copies = spec.make.map((m) => core.makeEffect(m, processor));      // a class named outright
			else {
				const src = from(spec.from);
				if (!src) continue;
				copies = src.atk.filter((f) => f.applies_to_attack_index(spec.at)).map(core.cloneEffect);
				for (const [e, f, v] of spec.set) if (copies[e]) copies[e][f] = v;
			}
			for (const c of copies) {
				c._default_attack_index_to_match = Number(i);
				if (hasOwn(c, "attack_index_to_match")) c.attack_index_to_match = Number(i);
				processor.register_attack_effect(card.effect_id, c);
			}
		}
		// its Ability: a class named outright (cardfx.js). The engine asks for a Pokémon's Ability by the card's effect id.
		if (fx.b) processor.register_effect(String(card.effect_id), core.makeEffect(fx.b, processor));
	};

	// ------------------------------------------------------------ cards / decks
	// ---- Chinese display text
	// A few cards are in the engine's data under their English name, with the Chinese name and texts in separate
	// fields (name_zh, text_zh) or, failing that, in meta.zh (taken from the official dataset by the data build).
	// The engine keeps using its own names. What is shown to the person is: a display copy of such cards (core.card),
	// and zhText(), which the interface applies to every piece of text it puts on screen.
	const ZH = Object.create(null);
	const hasCjk = (t) => /[\u4e00-\u9fff]/.test(String(t || ""));
	const zhFill = (data.meta && data.meta.zh) || {};
	const addZh = (en, zh) => {
		en = String(en || "").trim(); zh = String(zh || "").trim();
		if (en.length >= 3 && zh && zh !== en && !hasCjk(en) && /[A-Za-z]/.test(en) && !ZH[en]) ZH[en] = zh;
	};
	const displayCards = Object.create(null);
	for (const uid of cardIds) {
		const c = data.cards[uid], f = zhFill[uid] || null;
		const nameZh = String((f && f.name) || c.name_zh || "");               // the official name wins over upstream's own translation
		let differs = false;
		if (nameZh && !hasCjk(c.name)) { addZh(c.name, nameZh); differs = true; }
		const tr = (list, flist) => (list || []).map((a, i) => {
			const fz = flist && flist[i] ? flist[i] : null;
			const nz = String(a.name_zh || (fz && fz.name) || ""), tz = String(a.text_zh || (fz && fz.text) || "");
			const name = nz && !hasCjk(a.name) ? nz : a.name, text = tz && !hasCjk(a.text) ? tz : a.text;
			if (name !== a.name) addZh(a.name, name);
			if (name === a.name && text === a.text) return a;
			differs = true;
			return Object.assign({}, a, { name: name, text: text });
		});
		const attacks = tr(c.attacks, f && f.attacks), abilities = tr(c.abilities, f && f.abilities);
		if (differs) displayCards[uid] = Object.assign({}, c, { name: nameZh && !hasCjk(c.name) ? nameZh : c.name, attacks: attacks, abilities: abilities, engine_name: c.name });
	}
	const zhKeys = Object.keys(ZH).sort((a, b) => b.length - a.length);
	const zhRe = zhKeys.length ? new RegExp("(^|[^A-Za-z])(" + zhKeys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![A-Za-z])", "g") : null;
	const zhText = function (t) {
		if (!zhRe || typeof t !== "string" || !/[A-Za-z]/.test(t)) return t;
		return t.replace(zhRe, function (m, pre, key) { return pre + ZH[key]; });
	};
	core.zhDict = ZH;

	// ------------------------------------------------------------ other languages
	// Inside the rules engine everything stays as it is (Chinese). For the screen, a card is what cards-en.json or
	// cards-ja.json says it is in the language in use: its name, its attacks and Abilities, its text, and for each
	// Chinese printing the printing of that language with the same picture. A card that has no version in that
	// language is shown in Chinese, as before.
	const LANG = (typeof T === "function" && T.lang !== "zh" && data.cardsLang && data.cardsLang.lang === T.lang && data.cardsLang.v === 1) ? T.lang : "zh";
	const pack = LANG === "zh" ? null : data.cardsLang;
	const langCards = Object.create(null);                 // uid -> the card as the screen shows it in that language
	// what the engine calls something -> what the screen calls it: names of cards, attacks and Abilities, whole texts.
	// One Chinese name is one name over there for every card name and Ability, and for all but a handful of attacks
	// (电击 is Thunder Shock on ten cards and Static Shock on one). For those the commoner one is taken - unless the
	// cards at hand say which is meant: see core.nameScope below.
	const SHOW = new Map();
	const TWO_NAMES = new Set();                           // the attack names that are more than one name over there
	const scoped = new Map();                              // of those: what the cards at hand call them
	if (pack) {
		const votes = new Map();
		const attackNames = new Set();
		const vote = function (from, to) {
			from = String(from || ""); to = String(to || "");
			if (!from || !to || from === to) return;
			let v = votes.get(from);
			if (!v) votes.set(from, v = new Map());
			v.set(to, (v.get(to) || 0) + 1);
		};
		for (const uid of cardIds) {
			const e = pack.cards[uid];
			if (!e) continue;
			const raw = data.cards[uid], zc = displayCards[uid] || raw;
			const over = function (list, there, attacks) {
				return (list || []).map(function (a, i) {
					const x = there && there[i];
					if (!x) return a;
					vote(a.name, x[0]);
					if (attacks) attackNames.add(String(a.name || ""));
					if (a.text && x[1]) vote(a.text, x[1]);
					return Object.assign({}, a, { name: x[0], text: x[1] });
				});
			};
			const out = Object.assign({}, zc, { name: e[0], attacks: over(zc.attacks, e[1], true), abilities: over(zc.abilities, e[2], false), zh_name: zc.name, engine_name: raw.name, lang: LANG });
			if (!zc.attacks) delete out.attacks;
			if (!zc.abilities) delete out.abilities;
			// (a Pokémon's description is its attacks and Abilities once more, in Chinese: nothing shows it, and it is left out)
			out.description = zc.card_type !== "Pokemon" ? String(e[3] || "").replace(/\n+/g, "\n\n") : "";
			if (zc.evolves_from) out.evolves_from = e[4] || (pack.species && pack.species[zc.evolves_from]) || zc.evolves_from;
			vote(raw.name, e[0]);
			vote(zc.name, e[0]);
			if (zc.card_type !== "Pokemon" && zc.description && e[3]) vote(String(zc.description).trim(), out.description);
			langCards[uid] = out;
		}
		for (const zh of Object.keys(pack.species || {})) if (!votes.has(zh)) vote(zh, pack.species[zh]);
		votes.forEach(function (v, from) {
			let best = "", n = -1;
			v.forEach(function (count, to) { if (count > n || (count === n && to < best)) { best = to; n = count; } });
			SHOW.set(from, best);
			if (v.size > 1 && attackNames.has(from)) TWO_NAMES.add(from);
		});
		// a Pokémon it evolves from that the card's own entry and the list of species do not name (洗翠 索罗亚): as the card of that name is called
		for (const uid of Object.keys(langCards)) { const lc = langCards[uid]; if (lc.evolves_from && hasCjk(lc.evolves_from) && SHOW.has(lc.evolves_from)) lc.evolves_from = SHOW.get(lc.evolves_from); }
		// what the built-in decks and the preconstructed products are called (lang-xx.js has them from data/lang/names.json)
		const named = (T.pack && T.pack.names) || {};
		for (const zh of Object.keys(named)) if (!SHOW.has(zh)) SHOW.set(zh, named[zh]);
	}
	core.cardLang = LANG;                                  // "zh", or the language the cards are shown in
	// Text for the screen. Chinese: the few English names the engine has come out in Chinese. Another language: a name
	// or a text the cards of that language have comes out as it stands there; what the engine says in sentences is
	// put into that language by say.js (core.sayHook); anything else stays as it is.
	core.sayHook = null;
	// the name of a card, an attack or an Ability in the language in use (undefined: none that is known)
	const nameIn = function (t) { const s = scoped.size ? scoped.get(t) : undefined; return s !== undefined ? s : SHOW.get(t); };
	core.nameIn = nameIn;
	core.zhText = function (t) {
		if (LANG === "zh") return zhText(t);
		if (typeof t !== "string" || !hasCjk(t)) return t;
		const direct = nameIn(t);
		if (direct !== undefined) return direct;
		const inner = t.trim();
		const hit = inner !== t ? nameIn(inner) : undefined;
		if (hit !== undefined) return t.replace(inner, hit);
		return core.sayHook ? core.sayHook(t) : t;
	};
	core.zhName = function (t) { return LANG === "zh" ? (ZH[t] || t) : (nameIn(t) || ZH[t] || t); };
	core.shownMap = SHOW;
	// The cards at hand - the two decks of a match (a Match says so when it is made). An attack name that is two
	// names over there is shown as these cards have it, where all of them that have such an attack agree; where
	// they do not, or with no cards at hand (null), the commoner name stays. What the record of a match, a panel or
	// an animation says about an attack then agrees with what stands on the card. core.nameEpoch counts the changes:
	// say.js forgets what it has worked out when it sees another number.
	core.nameEpoch = 0;
	core.twoNames = function () { return Array.from(TWO_NAMES); };
	core.nameScope = function (uids) {
		const now = new Map();
		if (TWO_NAMES.size && uids) {
			const said = new Map();
			for (const uid of uids) {
				const lc = langCards[uid];
				if (!lc || !lc.attacks) continue;
				const zc = displayCards[uid] || data.cards[uid];
				(zc.attacks || []).forEach(function (a, i) {
					if (!TWO_NAMES.has(a.name) || !lc.attacks[i]) return;
					let s = said.get(a.name);
					if (!s) said.set(a.name, s = new Set());
					s.add(lc.attacks[i].name);
				});
			}
			said.forEach(function (s, from) { if (s.size === 1) now.set(from, Array.from(s)[0]); });
		}
		let same = now.size === scoped.size;
		if (same) now.forEach(function (to, from) { if (scoped.get(from) !== to) same = false; });
		if (same) return;
		scoped.clear();
		now.forEach(function (to, from) { scoped.set(from, to); });
		core.nameEpoch++;
	};
	core.card = function (uid) { return langCards[uid] || displayCards[uid] || data.cards[uid] || null; };          // for display
	// the same card with its Chinese words, whatever the language (what the deck guides and the lesson are written against)
	core.zhCard = function (uid) { return displayCards[uid] || data.cards[uid] || null; };
	core.hasLang = function (uid) { return LANG === "zh" || !!langCards[uid]; };
	core.rawCard = function (uid) { return data.cards[uid] || null; };                               // as the engine has it
	core.uidOf = function (entry) { return entry.set_code + "_" + entry.card_index; };
	const preconById = {};
	for (const p of data.meta.precon) preconById[p.id] = p;
	core.precon = function (id) { return preconById[id] || null; };

	function deckKind(id) {
		id = Number(id);
		if (preconById[id]) return "precon";
		if (Object.prototype.hasOwnProperty.call(userDecks, String(id))) return "user";
		return "meta";
	}
	core.deckKind = deckKind;
	core.deckJson = function (id) {
		const k = String(id);
		return userDecks[k] || data.decks[k] || null;
	};
	core.listDecks = function () {
		const out = [];
		const seen = new Set();
		for (const k of Object.keys(userDecks)) { seen.add(k); out.push(summary(userDecks[k], "user")); }
		for (const k of deckIds) { if (seen.has(k)) continue; out.push(summary(data.decks[k], deckKind(k))); }
		return out;
	};
	function summary(d, kind) {
		const s = { id: Number(d.id), name: d.deck_name || (T("卡组 {0}", d.id)), kind, total: 0, pokemon: 0, trainer: 0, energy: 0, date: d.import_date || "", env: "" };
		for (const e of d.cards || []) {
			const n = Number(e.count) || 0;
			s.total += n;
			const t = e.card_type || "";
			if (t === "Pokemon") s.pokemon += n; else if (t.indexOf("Energy") >= 0) s.energy += n; else s.trainer += n;
		}
		const m = /^(\d\d(?:\.\d)?)\s*/.exec(s.name);
		s.env = m ? m[1] : "";
		const pc = preconById[s.id];
		if (pc) { s.product = pc.product; s.date = pc.date; }
		return s;
	}
	core.deckEntries = function (id) {
		// [{uid, count, card}] in list order, with cards the engine cannot resolve flagged
		const d = core.deckJson(id);
		if (!d) return [];
		return (d.cards || []).map((e) => { const uid = core.uidOf(e); return { uid, count: Number(e.count) || 0, card: core.card(uid), entry: e }; });
	};
	// What is wrong with a deck (nothing: []). The sentences are the engine's own, in Chinese - they are put into the
	// language in use where they are shown, like everything the engine says - except the one about too many copies:
	// the engine counts copies by the name in its data, and a few cards are in the data twice (once under the English
	// name), so that count is made here instead, by the card's Chinese name whatever the language (a deck must not
	// be in order in one language and out of order in another), and said with the name the card is shown under.
	const COPIES_SAID = new RegExp("^" + Z("「") + "[\\s\\S]*" + Z("」数量为 ") + "\\d+" + Z(" 张，超过上限 4 张") + "$");
	core.validateDeck = function (deckJson) {
		const deck = C.DeckData.from_dict(GD.fromJS(deckJson));
		const msgs = Array.from(db.validate_deck(deck) || []).map(String).filter((m) => !COPIES_SAID.test(m));
		const byName = Object.create(null), shownAs = Object.create(null);
		for (const e of (deckJson && deckJson.cards) || []) {
			const uid = core.uidOf(e), zc = core.zhCard(uid);
			if (!zc || zc.card_type === "Basic Energy") continue;
			byName[zc.name] = (byName[zc.name] || 0) + (Number(e.count) || 0);
			shownAs[zc.name] = core.card(uid).name;
		}
		for (const n of Object.keys(byName)) if (byName[n] > 4) msgs.push(T("「{0}」数量为 {1} 张，超过上限 4 张", shownAs[n], byName[n]));
		return msgs;
	};
	// how many copies of a card's name a list of deck entries holds (by the Chinese name, as above)
	core.copiesOf = function (cards, uid) {
		const zc = core.zhCard(uid), name = zc ? zc.name : null;
		let n = 0;
		for (const e of cards || []) { const z = core.zhCard(core.uidOf(e)); if (z && z.name === name) n += Number(e.count) || 0; }
		return n;
	};
	core.nextUserDeckId = function () {
		let id = USER_DECK_BASE + 1;
		while (userDecks[String(id)] || data.decks[String(id)]) id++;
		return id;
	};
	core.saveUserDeck = function (deckJson) {
		const d = JSON.parse(JSON.stringify(deckJson));
		d.id = Number(d.id) || core.nextUserDeckId();
		if (deckKind(d.id) !== "user" && data.decks[String(d.id)]) d.id = core.nextUserDeckId();
		d.total_cards = (d.cards || []).reduce((s, e) => s + (Number(e.count) || 0), 0);
		d.updated_at = Math.floor(Date.now() / 1000);
		userDecks[String(d.id)] = d;
		store.set("userdecks", userDecks);
		db.save_deck(C.DeckData.from_dict(GD.fromJS(d)));
		return d.id;
	};
	core.deleteUserDeck = function (id) {
		const k = String(id);
		if (!userDecks[k]) return false;
		delete userDecks[k];
		store.set("userdecks", userDecks);
		db.delete_deck(Number(id));
		const skins = store.get("skins", {});
		if (skins[k]) { delete skins[k]; store.set("skins", skins); }
		core.clearProgress(id);                                  // a deck made later could get the same number
		core.setMat(null, id);
		core.setNote(id, "");
		const hist = store.get("deckhist", null);
		if (hist && typeof hist === "object" && hist[k]) { delete hist[k]; store.set("deckhist", hist); }      // (its versions go with it)
		return true;
	};
	core.copyDeck = function (id, name) {
		const src = core.deckJson(id);
		if (!src) return 0;
		const d = JSON.parse(JSON.stringify(src));
		d.id = core.nextUserDeckId();
		d.deck_name = name || (T("{0} · 副本", src.deck_name || T("卡组")));
		d.source_url = "";
		const newId = core.saveUserDeck(d);
		const skins = store.get("skins", {});
		const base = {};
		for (const e of core.deckEntries(id)) base[e.uid] = core.skinsFor(id, e.uid, e.count);
		skins[String(newId)] = base;
		store.set("skins", skins);
		const own = core.mats().decks[String(Number(id))];
		if (own) core.setMat(own, newId);                        // a background chosen for the deck goes along with the copy
		const note = core.noteOf(id);
		if (note) core.setNote(newId, note);                     // and so do the player's notes on it
		return newId;
	};
	core.makeEntry = entryOf;
	// "new" cards: released within about three months of the newest card of the data pack (the deck editor can
	// narrow its list to them - a way to find what a new version has added)
	const FRESH_FROM = (function () {
		let newest = "";
		for (const uid of cardIds) { const d = String(data.cards[uid].release_date || "").slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > newest) newest = d; }
		if (!newest) return "9999";
		const t = Date.UTC(Number(newest.slice(0, 4)), Number(newest.slice(5, 7)) - 1, Number(newest.slice(8, 10))) - 100 * 86400000;
		return new Date(t).toISOString().slice(0, 10);
	})();
	core.freshFrom = FRESH_FROM;
	core.isFresh = function (c) { return !!c && String(c.release_date || "").slice(0, 10) >= FRESH_FROM; };
	core.searchCards = function (q, filter) {
		q = (q || "").trim().toLowerCase();
		const out = [];
		for (const uid of cardIds) {
			const c = data.cards[uid];
			if (filter && !filter(c, uid)) continue;
			if (q) {
				const hay = ((c.name || "") + " " + (c.name_zh || "") + " " + (c.name_en || "") + " " + (langCards[uid] ? langCards[uid].name : "") + " " + uid).toLowerCase();
				if (hay.indexOf(q) < 0) continue;
			}
			out.push(uid);
		}
		return out;
	};
	core.cardStatus = function (uid) {
		// "implemented" | "unimplemented"  (as judged by the engine's own audit helper)
		const c = data.cards[uid];
		if (!c) return "missing";
		try {
			const cd = db.get_card(c.set_code, c.card_index);
			if (cd && C.CardImplementationStatus.is_unimplemented(cd)) return "unimplemented";
		} catch (e) { /* fall through */ }
		return "implemented";
	};

	// ------------------------------------------------------------ printings
	const P = data.prints;
	// ---- printings chosen under an earlier revision of the pictures
	// A choice of printing is kept as [product, picture number]. The dataset renumbers the pictures of a product
	// when cards are added to it (see IMG_REPO above), so when the tool is built from a later revision, some of
	// those numbers mean another picture. meta.moved (tools/build/moved_prints.py) says which numbers of the
	// revision before became which; the choices kept in this browser are carried over once, and "imgrev" notes
	// which revision they are for. Every version up to 1.11.0 was built from FIRST_REV and kept no such note.
	const FIRST_REV = "76c1f5214bcd766a6ae15ef2904fb0adeb4d5a94";
	const IMG_REV = data.meta && data.meta.img_rev ? String(data.meta.img_rev) : "";
	const MOVED = data.meta && data.meta.moved && data.meta.moved.map && typeof data.meta.moved.map === "object" ? data.meta.moved : null;
	// skins: { deck: { card: [[product, number] or null, ...] } }, changed in place; -> how many choices moved.
	// fromRev: the revision they were made under (nothing is done unless it is the one meta.moved starts from)
	function moveSkins(skins, fromRev) {
		if (!MOVED || !skins || typeof skins !== "object" || String(fromRev) !== String(MOVED.from) || String(fromRev) === IMG_REV) return 0;
		let n = 0;
		for (const dk of Object.keys(skins)) {
			const deck = skins[dk];
			if (!deck || typeof deck !== "object") continue;
			for (const uid of Object.keys(deck)) {
				const refs = deck[uid];
				if (!Array.isArray(refs)) continue;
				for (let i = 0; i < refs.length; i++) {
					const r = refs[i];
					if (!Array.isArray(r)) continue;
					const m = MOVED.map[String(r[0])];
					if (!m || !Object.prototype.hasOwnProperty.call(m, String(r[1]))) continue;
					const to = Number(m[String(r[1])]);
					refs[i] = to >= 0 ? [r[0], to] : null;              // (-1: that picture is gone - the default printing is shown)
					n++;
				}
			}
		}
		return n;
	}
	core.imgRev = IMG_REV;
	(function () {
		const kept = store.get("imgrev", null);
		if (kept === IMG_REV) return;
		const all = store.get("skins", {});
		if (moveSkins(all, typeof kept === "string" && kept ? kept : FIRST_REV)) store.set("skins", all);
		store.set("imgrev", IMG_REV);
	})();
	// (after the above: what a replaced card is shown with is a picture number of this revision)
	if (Object.keys(goneMoves).length) {
		const all = store.get("skins", {});
		for (const dk of Object.keys(goneMoves)) {
			if (!all[dk] || typeof all[dk] !== "object") all[dk] = {};
			moveGoneSkins(all[dk], goneMoves[dk]);
			if (!Object.keys(all[dk]).length) delete all[dk];
		}
		store.set("skins", all);
	}
	core.printsOf = function (uid) {
		const ref = P.cards[uid];
		if (!ref) return [];
		return P.groups[ref[0]];
	};
	core.printInfo = function (p) {
		const col = P.collections[String(p[0])] || ["", "", ""];
		// code: the product the picture is filed under; set: the product the card itself belongs to (prints.json
		// names it only where it is another one - a printing of "收集啦151 聚" is a card of 151C)
		return { ref: [p[0], p[1]], number: p[2] || "", rarity: p[3] || "", code: col[0], set: p[4] || col[0], collection: col[1], date: col[2], rank: rarityRank(p[3]) };
	};
	core.rarityRank = rarityRank;
	// The printing of the language in use that stands for a Chinese printing of a card:
	//   { index, set, name, number, no, rarity, same, like, small, large }
	//   same: it shows the same picture as the Chinese printing (else it is that language's regular printing of the
	//   card); like: a Chinese printing that does show its picture - the one asked about when same, else another one
	//   or null; small / large: the addresses of its picture; index: which of the card's printings over there it is.
	// null in Chinese, and for a card or a printing that has no version in that language.
	function langGroup(uid) {
		if (!pack) return null;
		const at = P.cards[uid];
		const g = at ? pack.groups[String(at[0])] : null;
		return g ? { g: g, group: P.groups[at[0]], first: at[1] } : null;
	}
	function langEntry(lg, j, i, same) {
		const r = lg.g[0][j], st = pack.sets[r[0]] || ["", ""];
		const path = String(r[3]).split("/").map(encodeURIComponent).join("/");
		let like = null;
		if (same) like = [lg.group[i][0], lg.group[i][1]];
		else for (let k = 0; k < lg.group.length; k++) if (lg.g[1][k] === j) { like = [lg.group[k][0], lg.group[k][1]]; break; }
		// 109/091, as the card itself has it (the lists leave the zeros of the total out)
		const total = r[2] && /^\d+$/.test(r[1]) && /^\d+$/.test(r[2]) ? String(r[2]).padStart(String(r[1]).length, "0") : r[2];
		return { index: j, set: st[0], name: st[1], number: r[1] + (total ? "/" + total : ""), no: r[1], rarity: r[4] || "", same: same, like: like,
			small: pack.pic.base + path + pack.pic.small, large: pack.pic.base + path + pack.pic.large };
	}
	core.langPrint = function (uid, ref) {
		const lg = ref ? langGroup(uid) : null;
		if (!lg) return null;
		let i = -1;
		for (let k = 0; k < lg.group.length; k++) if (lg.group[k][0] === ref[0] && lg.group[k][1] === ref[1]) { i = k; break; }
		const x = i < 0 ? null : lg.g[1][i];
		if (x === null || x === undefined) return null;
		return langEntry(lg, x >= 0 ? x : -x - 1, i, x >= 0);
	};
	// The printings a card has in the language in use, in the order of the Chinese ones (rarest first), each with the
	// Chinese printing that is stored when it is chosen: one that shows the same picture (the card's first printing
	// if that is one of them); where no Chinese printing shows it, the first one it is shown for.
	// [] in Chinese and for a card that has no version in that language.
	core.langPrintsOf = function (uid) {
		const lg = langGroup(uid);
		if (!lg) return [];
		const n = lg.g[0].length, rep = new Array(n).fill(-1), exact = new Array(n).fill(false);
		const order = [];
		if (lg.first >= 0 && lg.first < lg.group.length) order.push(lg.first);
		for (let i = 0; i < lg.group.length; i++) if (i !== lg.first) order.push(i);
		for (const i of order) {
			const x = lg.g[1][i];
			if (x === null || x === undefined) continue;
			const j = x >= 0 ? x : -x - 1;
			if (x >= 0 && !exact[j]) { rep[j] = i; exact[j] = true; }
			else if (rep[j] < 0) rep[j] = i;
		}
		const out = [];
		for (let j = 0; j < n; j++) if (rep[j] >= 0) out.push({ at: rep[j], ref: [lg.group[rep[j]][0], lg.group[rep[j]][1]], lp: langEntry(lg, j, rep[j], exact[j]) });
		// rarest first, as the Chinese printings are; a printing no Chinese one shows comes after those
		out.sort(function (a, b) { return (a.lp.same ? 0 : 1) - (b.lp.same ? 0 : 1) || lowest(lg, a.lp.index) - lowest(lg, b.lp.index); });
		return out.map(function (e) { return { ref: e.ref, lp: e.lp }; });
	};
	function lowest(lg, j) {
		for (let k = 0; k < lg.group.length; k++) { const x = lg.g[1][k]; if (x === j || x === -j - 1) return k; }
		return lg.group.length;
	}
	// Are the cards' pictures those of the language in use? (They are unless the player keeps the Chinese ones.)
	core.langPics = function () { return !!pack && core.prefs().zhPics !== true; };
	// May those pictures be asked for in the way that lets the tool keep them on the device? (cards-xx.json says
	// whether the site they stand on is one that other tools are meant to read from; ui.js finds out if it is not.)
	core.langPicCors = !!(pack && pack.pic && pack.pic.cors === true);
	// A site that turned out not to allow that is asked plainly from the start for a week: without this note every
	// visit would find it out anew, with two requests for each of the first pictures. (A week, not for ever: the
	// site may change its mind. The note is for one language and is no setting: it is not part of a backup.)
	const PLAIN_FOR = 7 * 24 * 3600 * 1000;
	core.langPicPlain = function () {
		const n = store.get("langpic", null), now = Date.now();
		return !!n && n.lang === LANG && n.plain === true && Number(n.t) <= now && now - Number(n.t) < PLAIN_FOR;
	};
	core.noteLangPicPlain = function () { if (LANG !== "zh") store.set("langpic", { lang: LANG, plain: true, t: Date.now() }); };
	function findPrint(uid, ref) {
		if (!ref) return null;
		for (const p of core.printsOf(uid)) if (p[0] === ref[0] && p[1] === ref[1]) return p;
		return null;
	}
	core.defaultPrint = function (deckId, uid) {
		const pc = preconById[Number(deckId)];
		if (pc && pc.skins[uid]) { const p = findPrint(uid, pc.skins[uid]); if (p) return p; }
		const ref = P.cards[uid];
		if (!ref) return null;
		const g = P.groups[ref[0]];
		return g[ref[1]] || g[g.length - 1] || null;
	};
	core.bestPrint = function (uid) {
		const g = core.printsOf(uid);
		return g.length ? g[0] : null;      // groups are stored highest rarity first
	};
	core.skinsFor = function (deckId, uid, count) {
		// one [collection, index] per copy
		const all = store.get("skins", {});
		const mine = (all[String(deckId)] || {})[uid];
		const def = core.defaultPrint(deckId, uid);
		const out = [];
		for (let i = 0; i < count; i++) {
			let p = mine && mine[i] ? findPrint(uid, mine[i]) : null;
			if (!p) p = def;
			out.push(p ? [p[0], p[1]] : null);
		}
		return out;
	};
	core.setSkin = function (deckId, uid, copyIndex, ref, count) {
		const all = store.get("skins", {});
		const k = String(deckId);
		if (!all[k]) all[k] = {};
		const cur = core.skinsFor(deckId, uid, count);
		if (copyIndex < 0) for (let i = 0; i < count; i++) cur[i] = ref;
		else cur[copyIndex] = ref;
		all[k][uid] = cur;
		store.set("skins", all);
	};
	core.maxRarityAll = function (deckId) {
		const all = store.get("skins", {});
		const k = String(deckId);
		all[k] = all[k] || {};
		let changed = 0;
		for (const e of core.deckEntries(deckId)) {
			const best = core.bestPrint(e.uid);
			if (!best) continue;
			all[k][e.uid] = Array.from({ length: e.count }, () => [best[0], best[1]]);
			changed++;
		}
		store.set("skins", all);
		return changed;
	};
	core.resetSkins = function (deckId) {
		const all = store.get("skins", {});
		delete all[String(deckId)];
		store.set("skins", all);
	};
	const DEFAULT_IMG_BASE = IMG_REPO + (data.meta && data.meta.img_rev ? String(data.meta.img_rev) : "main") + "/";
	core.DEFAULT_IMG_BASE = DEFAULT_IMG_BASE;
	// A larger picture of a card, for looking at it on its own (inspect.js): asked for only when the player has
	// switched that on (hd), at an address made from this pattern - {set} is the code of the card's set, {no} its
	// number. The pattern is the one the original project takes its pictures from, a card database kept by players.
	const HD_URL = "https://tcg.mik.moe/static/img/{set}/{no}.png";
	core.HD_URL = HD_URL;
	// Is this a pattern such a picture may be asked for at? https, with both places to fill in after the host's
	// name (a computer's own address may be plain http: that is where somebody tries out a copy of their own).
	core.hdUrlOk = function (v) {
		return typeof v === "string" && v.length <= 300 && /^(?:https:\/\/[A-Za-z0-9.\-]+(?::\d{1,5})?|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?)\/[^\s"'<>\\]*$/.test(v) && v.indexOf("{set}") > 0 && v.indexOf("{no}") > 0;
	};
	const LANGS = ["en", "zh", "ja"];
	// the levels of the computer opponent: 1 white .. 4 gold, 5 rainbow (1.12.0); see "the computer opponent's levels" below
	const LEVEL_LIST = [1, 2, 3, 4, 5];
	const perLevel = () => LEVEL_LIST.map(() => 0);
	core.prefs = function () {
		const p = Object.assign({ imgBase: DEFAULT_IMG_BASE, images: true, aiSpeed: 1, lastPlayerDeck: 9900005, lastAiDeck: 9900001, first: "coin", confirmEnd: true, vibrate: false, level: 3, hd: false, hdUrl: HD_URL, aids: true, stack: true }, store.get("prefs", {}));
		if (LEVEL_LIST.indexOf(p.level) < 0) p.level = 3;
		// any revision of the dataset itself follows this build's revision; only a mirror somebody typed in is kept
		if (!p.imgBase || isDatasetBase(p.imgBase)) p.imgBase = DEFAULT_IMG_BASE;
		if (p.hd !== true) p.hd = false;
		if (!core.hdUrlOk(p.hdUrl)) p.hdUrl = HD_URL;
		if (LANGS.indexOf(p.lang) < 0) delete p.lang;                          // no language chosen yet: there is no default to store
		if (p.zhPics !== true) delete p.zhPics;                                // the Chinese pictures in another language: only where chosen
		return p;
	};
	// The language chosen on this device; "" when none was chosen yet (the tool then starts in English, see boot.js).
	// It takes effect when the page is loaded: the words of a language come in before the interface is built.
	core.LANGS = LANGS;
	core.lang = function () { const p = store.get("prefs", {}) || {}; return LANGS.indexOf(p.lang) >= 0 ? p.lang : ""; };
	core.setPrefs = function (patch) {
		const p = Object.assign(core.prefs(), patch);
		if (!p.imgBase || isDatasetBase(p.imgBase)) delete p.imgBase;          // the default is never stored: it changes together with the data
		if (p.hd !== true) delete p.hd;                                        // off is what a device that never chose has
		if (!core.hdUrlOk(p.hdUrl) || p.hdUrl === HD_URL) delete p.hdUrl;      // the default is never stored either
		if (LANGS.indexOf(p.lang) < 0) delete p.lang;
		if (p.zhPics !== true) delete p.zhPics;
		store.set("prefs", p);
		return core.prefs();
	};
	// The look (colours): which one, and the two colours of the player's own. A device that never chose stores
	// nothing here; theme.js knows what each look is made of.
	const THEMES = ["dark", "light", "sepia", "gray", "black", "auto", "custom"];
	const hexOk = function (v) { return typeof v === "string" && /^#[0-9a-f]{6}$/.test(v); };
	core.THEMES = THEMES;
	core.theme = function () {
		const p = store.get("prefs", {}) || {};
		const out = { mode: THEMES.indexOf(p.theme) >= 0 ? p.theme : "dark", bg: hexOk(p.themeBg) ? p.themeBg : "", acc: hexOk(p.themeAcc) ? p.themeAcc : "" };
		if (out.mode === "custom" && !out.bg) out.mode = "dark";
		return out;
	};
	core.setTheme = function (patch) {
		const t = core.theme(), q = patch || {};
		if (hexOk(q.bg)) t.bg = q.bg;
		if (hexOk(q.acc)) t.acc = q.acc;
		if (THEMES.indexOf(q.mode) >= 0 && (q.mode !== "custom" || t.bg)) t.mode = q.mode;
		core.setPrefs({ theme: t.mode === "dark" ? undefined : t.mode, themeBg: t.bg || undefined, themeAcc: t.acc || undefined });
		return core.theme();
	};
	core.imageUrl = function (ref) {
		if (!ref) return "";
		const pr = core.prefs();
		if (!pr.images) return "";
		return (pr.imgBase || DEFAULT_IMG_BASE) + "img/" + ref[0] + "/" + ref[1] + ".png";
	};

	// ------------------------------------------------------------ match records
	// r.level: the opponent's level, 1 white .. 5 rainbow. Records written before there were levels have none; the
	// opponent of that version played about as well as purple does now, so they count as purple.
	const recLevel = (r) => (LEVEL_LIST.indexOf(r && r.level) >= 0 ? r.level : 3);
	core.recordLevel = recLevel;
	core.records = function () { return store.get("records", []); };
	const REC_MAX = 300;
	core.addRecord = function (r) {
		core.progressAll();                        // where there is no store of colours yet it is made from the records as they are, before this one (counted just below) joins them
		const list = core.records();
		if (deckKind(r.me) === "user") { const dv = noteVersion(r.me, !!r.win, r.t); if (dv) r.dv = dv; }          // (2.0.0: which version of the deck)
		list.unshift(r);
		if (list.length > REC_MAX) list.length = REC_MAX;
		store.set("records", list);
		core.noteResult(r.me, recLevel(r), !!r.win, r.t);
	};

	// ------------------------------------------------------------ colours: which levels a deck has beaten
	// Kept on the deck the player used: { deckId: { w: [wins against white, green, purple, gold, rainbow], n: [games...], t } }.
	// It is a store of its own, so it outlives the list of records (which is capped and can be cleared). (Up to
	// 1.11.0 there were four levels and the lists had four places: a list of four is one of five with nothing in the fifth.)
	function cleanProgress(obj) {
		const out = Object.create(null);
		if (!obj || typeof obj !== "object") return out;
		const four = (a) => LEVEL_LIST.map((lv, i) => Math.max(0, Math.min(99999, Math.floor(Number(Array.isArray(a) ? a[i] : 0)) || 0)));
		for (const k of Object.keys(obj)) {
			if (!/^\d{1,12}$/.test(k) || !obj[k] || typeof obj[k] !== "object") continue;
			const w = four(obj[k].w), n = four(obj[k].n);
			for (let i = 0; i < LEVEL_LIST.length; i++) if (n[i] < w[i]) n[i] = w[i];
			out[k] = { w: w, n: n, t: Number(obj[k].t) || 0 };
		}
		return out;
	}
	core.progressAll = function () {
		let p = store.get("progress", null);
		if (!p) {
			// first run of a version with colours: what the records already say
			p = Object.create(null);
			for (const r of core.records()) {
				const k = String(Number(r.me) || 0), i = recLevel(r) - 1;
				if (!p[k]) p[k] = { w: perLevel(), n: perLevel(), t: 0 };
				p[k].n[i]++; if (r.win) p[k].w[i]++;
				if ((Number(r.t) || 0) > p[k].t) p[k].t = Number(r.t) || 0;
			}
			store.set("progress", p);
		}
		return cleanProgress(p);
	};
	core.progress = function (deckId) {
		const e = core.progressAll()[String(Number(deckId))] || { w: perLevel(), n: perLevel(), t: 0 };
		let top = 0;
		for (let i = 0; i < LEVEL_LIST.length; i++) if (e.w[i] > 0) top = i + 1;
		return { wins: e.w.slice(), games: e.n.slice(), top: top, played: e.n.reduce((a, b) => a + b, 0), t: e.t };
	};
	// returns the level whose colour this result lit for the first time, or 0
	core.noteResult = function (deckId, level, win, when) {
		const all = core.progressAll();
		const k = String(Number(deckId)), i = core.levelOf(level) - 1;
		if (!all[k]) all[k] = { w: perLevel(), n: perLevel(), t: 0 };
		const first = win && all[k].w[i] === 0;
		all[k].n[i]++; if (win) all[k].w[i]++;
		all[k].t = Number(when) || Date.now();
		store.set("progress", all);
		return first ? i + 1 : 0;
	};
	core.clearProgress = function (deckId) {
		if (deckId == null) { store.set("progress", {}); return; }
		const all = core.progressAll();
		delete all[String(Number(deckId))];
		store.set("progress", all);
	};

	// ------------------------------------------------------------ table backgrounds
	// What the table wears: one background for every match and, where the player wants it, one of its own for a deck
	// (the deck the player uses decides). An id is "p:<name>" - a background drawn by mat.js, "p:default" being the
	// table as it always was - or "u:<id>", a picture the player added. Only the description of such a picture is
	// kept here; the picture itself is kept by the interface (it is too big for this store, which this tool shares
	// with everything else on the same site).
	const MAT_MAX = 6;
	const MAT_ID = /^(?:p:[a-z0-9-]{1,24}|u:[a-z0-9]{6,16})$/;
	const MAT_PIC = /^u:[a-z0-9]{6,16}$/;
	const within = (v, lo, hi, fb) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb; };
	// how a background is shown: darkened by "dim"; a picture also has its place (the point of the picture that sits
	// in the middle of the table), its size (1 = just covers the table), quarter turns, and blur
	function cleanAdj(a, picture) {
		a = a && typeof a === "object" ? a : {};
		const o = { dim: within(a.dim, 0, 0.8, picture ? 0.2 : 0) };
		if (picture) {
			o.blur = within(a.blur, 0, 12, 0);
			o.fx = within(a.fx, 0, 1, 0.5); o.fy = within(a.fy, 0, 1, 0.5);
			o.zoom = within(a.zoom, 0.05, 5, 1);
			o.rot = [0, 90, 180, 270].indexOf(Number(a.rot)) >= 0 ? Number(a.rot) : 0;
		}
		return o;
	}
	function cleanMat(obj) {
		const out = { cur: "", decks: {}, adj: {}, imgs: [] };
		if (!obj || typeof obj !== "object") return out;
		const have = new Set();
		for (const im of Array.isArray(obj.imgs) ? obj.imgs : []) {
			if (!im || typeof im.id !== "string" || !MAT_PIC.test(im.id) || have.has(im.id) || out.imgs.length >= MAT_MAX) continue;
			const w = Math.floor(Number(im.w)), hh = Math.floor(Number(im.h));
			if (!(w >= 1 && w <= 8192 && hh >= 1 && hh <= 8192)) continue;
			have.add(im.id);
			out.imgs.push({ id: im.id, w: w, h: hh, avg: /^#[0-9a-f]{6}$/.test(String(im.avg)) ? String(im.avg) : "#1b2420", t: Number(im.t) || 0 });
		}
		// a choice that points at a picture which is no longer there falls back by itself
		const known = (id) => typeof id === "string" && MAT_ID.test(id) && (id.charAt(0) === "p" || have.has(id));
		if (known(obj.cur) && obj.cur !== "p:default") out.cur = obj.cur;
		if (obj.decks && typeof obj.decks === "object") {
			for (const k of Object.keys(obj.decks)) if (/^\d{1,12}$/.test(k) && known(obj.decks[k])) out.decks[String(Number(k))] = obj.decks[k];
		}
		if (obj.adj && typeof obj.adj === "object") {
			for (const k of Object.keys(obj.adj)) if (known(k) && k !== "p:default") out.adj[k] = cleanAdj(obj.adj[k], k.charAt(0) === "u");
		}
		return out;
	}
	core.MAT_MAX = MAT_MAX;
	core.mats = function () { return cleanMat(store.get("mat", null)); };
	// the background of a match played with this deck (no deck: the one for every match)
	core.matOf = function (deckId) {
		const st = core.mats();
		const own = deckId == null ? "" : (st.decks[String(Number(deckId))] || "");
		return { id: own || st.cur || "p:default", own: !!own };
	};
	// deckId == null: the background for every match. With a deck: that deck's own; id == null takes it away again.
	core.setMat = function (id, deckId) {
		const st = core.mats();
		const fine = typeof id === "string" && MAT_ID.test(id) && (id.charAt(0) === "p" || st.imgs.some((im) => im.id === id));
		if (deckId == null) {
			if (!fine) return false;
			st.cur = id === "p:default" ? "" : id;
		} else {
			const k = String(Number(deckId));
			if (!/^\d{1,12}$/.test(k)) return false;
			if (id == null) { if (!st.decks[k]) return true; delete st.decks[k]; }
			else { if (!fine) return false; st.decks[k] = id; }
		}
		return store.set("mat", st);
	};
	core.matAdj = function (id) { return cleanAdj(core.mats().adj[id], String(id).charAt(0) === "u"); };
	core.setMatAdj = function (id, patch) {
		const st = core.mats();
		if (typeof id !== "string" || !MAT_ID.test(id) || id === "p:default" || (id.charAt(0) === "u" && !st.imgs.some((im) => im.id === id))) return false;
		st.adj[id] = cleanAdj(Object.assign({}, st.adj[id], patch), id.charAt(0) === "u");
		return store.set("mat", st);
	};
	// meta: { w, h, avg, id? } of a picture the interface has just taken in; returns its id, or "" when there is no room
	core.addMatImage = function (meta) {
		const st = core.mats();
		if (st.imgs.length >= MAT_MAX) return "";
		let id = meta && typeof meta.id === "string" && MAT_PIC.test(meta.id) ? meta.id : "";
		while (!id || st.imgs.some((im) => im.id === id)) id = "u:" + (Math.random().toString(36) + "00000000").slice(2, 10).replace(/[^a-z0-9]/g, "0");
		st.imgs.unshift({ id: id, w: meta.w, h: meta.h, avg: meta.avg, t: Date.now() });
		const clean = cleanMat(st);
		if (!clean.imgs.some((im) => im.id === id)) return "";
		return store.set("mat", clean) ? id : "";
	};
	core.removeMatImage = function (id) {
		const st = core.mats();
		st.imgs = st.imgs.filter((im) => im.id !== id);
		return store.set("mat", cleanMat(st));
	};
	// keeps only the pictures that are really on this device; returns the ids that were dropped
	core.pruneMatImages = function (present) {
		const keep = new Set(present || []);
		const st = core.mats();
		const gone = st.imgs.filter((im) => !keep.has(im.id)).map((im) => im.id);
		if (!gone.length) return gone;
		st.imgs = st.imgs.filter((im) => keep.has(im.id));
		store.set("mat", cleanMat(st));
		return gone;
	};

	// ------------------------------------------------------------ the back of the cards
	// What a card shows when it is turned over in the inspector (inspect.js): this tool's own drawing, or a picture
	// the player added. Only the description of that picture is kept here - its size, when it was added, whether it
	// is in use; the picture itself is kept by the interface, beside the table backgrounds. Nothing is stored until
	// the player adds a picture.
	function cleanBack(b) {
		const out = { pic: null, on: false };
		const q = b && typeof b === "object" ? b.pic : null;
		if (q && typeof q === "object") {
			const w = Math.floor(Number(q.w)), hh = Math.floor(Number(q.h));
			if (w >= 60 && w <= 2000 && hh >= 80 && hh <= 2800) { out.pic = { w: w, h: hh, t: Math.max(0, Number(q.t) || 0) }; out.on = b.on !== false; }
		}
		return out;
	}
	core.back = function () { return cleanBack(store.get("back", null)); };
	// pic: { w, h, t } or null (no picture of the player's any more); on: whether it is the back that is shown
	core.setBack = function (pic, on) {
		const v = cleanBack({ pic: pic, on: on });
		if (v.pic) store.set("back", v); else store.remove("back");
		return core.back();
	};

	// ------------------------------------------------------------ the coin (2.1.0)
	// Which coin is tossed at the table (and turned about in the coin viewer): one of the coins the tool brings, or
	// one of the player's own making - a metal, and for each side a sign of the tool's or a picture of the player's.
	// Only what the coin looks like: how a toss comes out is the engine's business, as ever. A picture of the
	// player's is small (it is drawn down to the size of a coin face before it is kept) and is kept here, with the
	// description, as text - so a backup carries it as it carries everything else in this store.
	//   { id: "<name>" }                                   one of the tool's coins (coin.js knows them; unknown names fall back there)
	//   { id: "diy", metal, head: side, tail: side }       side: { sign: "<name>" } or { pic: "data:image/jpeg;base64,..." }
	const COIN_NAME = /^[a-z0-9]{1,16}$/, COIN_PIC = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{200,90000}$/;
	function cleanCoinSide(s, fallback) {
		if (s && typeof s === "object") {
			if (typeof s.pic === "string" && COIN_PIC.test(s.pic)) return { pic: s.pic };
			if (typeof s.sign === "string" && COIN_NAME.test(s.sign)) return { sign: s.sign };
		}
		return { sign: fallback };
	}
	function cleanCoin(c) {
		if (!c || typeof c !== "object" || typeof c.id !== "string" || !COIN_NAME.test(c.id)) return { id: "brass" };
		if (c.id !== "diy") return { id: c.id };
		return { id: "diy", metal: typeof c.metal === "string" && COIN_NAME.test(c.metal) ? c.metal : "brass", head: cleanCoinSide(c.head, "fan"), tail: cleanCoinSide(c.tail, "rings") };
	}
	core.coin = function () { return cleanCoin(store.get("coin", null)); };
	// the coin of the player's own making, whether it is the one in use or not (null: none was made)
	core.coinDiy = function () { const v = store.get("coindiy", null); const c = v ? cleanCoin(v) : null; return c && c.id === "diy" ? c : null; };
	// -> the coin that is now kept (the tool's first coin is what a device that never chose has: nothing is stored
	// for it). A coin of the player's making is also put aside, so that it can be chosen again after another one.
	core.setCoin = function (c) {
		const v = cleanCoin(c);
		if (v.id === "brass") store.remove("coin"); else store.set("coin", v);
		if (v.id === "diy") store.set("coindiy", v);
		return core.coin();
	};

	// ------------------------------------------------------------ the match in progress (survives a reload)
	// two decks as a recording holds them: objects with a list of cards each
	function deckPairOk(d) { return Array.isArray(d) && d.length === 2 && d.every(function (x) { return !!x && typeof x === "object" && Array.isArray(x.cards) && x.cards.length > 0 && x.cards.length <= 60; }); }
	core.saveCurrent = function (m) {
		if (!m || m.over) { store.remove("current"); return; }
		const cur = { playerDeck: Number(m.opts.playerDeck), aiDeck: Number(m.opts.aiDeck), seed: m.seed, first: m.opts.first, journal: m.journal, t: Date.now(), v: VERSION };
		if (!m.opts.legacy) cur.level = m.level;                   // a match begun before there were levels stays one
		// a match that goes on from a step of a recording (2.0.0): the decks as they were when the recording was
		// made go along - the decks of today may be others - and where it came from
		if (m.opts.branch && m.opts.decks) { cur.branch = { rid: String(m.opts.branch.rid || ""), cut: Math.max(0, Math.floor(Number(m.opts.branch.cut)) || 0) }; cur.decks = m.opts.decks; }
		const looks = m.looks();
		if (looks) cur.looks = looks;                              // (the fifth level: see makeDeep)
		const mode = cleanMode(m.opts.mode);
		if (mode) cur.mode = mode;                                 // (2.0.0: a match of the gym challenge or of a tournament)
		store.set("current", cur);
	};
	core.loadCurrent = function () {
		const c = store.get("current", null);
		if (!c || !Array.isArray(c.journal) || !Number.isInteger(c.seed)) return null;
		if (c.branch && typeof c.branch === "object" && deckPairOk(c.decks)) c.branch = { rid: String(c.branch.rid || ""), cut: Math.max(0, Math.floor(Number(c.branch.cut)) || 0) };
		else { delete c.branch; delete c.decks; if (!core.deckJson(c.playerDeck) || !core.deckJson(c.aiDeck)) return null; }
		if (["coin", "me", "ai"].indexOf(c.first) < 0) return null;
		// No level: saved by the version without levels. Its opponent has to play exactly as it did then, or the
		// saved inputs would no longer fit the table.
		if (LEVEL_LIST.indexOf(c.level) < 0) { delete c.level; c.legacy = true; }
		// what the fifth level's looking came to so far (so that it is not done again): numbers only, or nothing
		if (c.level === 5 && Array.isArray(c.looks) && c.looks.length <= 20000 && c.looks.every((l) => Array.isArray(l) && l.length === 4 && l.every(Number.isInteger))) c.looks = c.looks.map((l) => l.slice());
		else delete c.looks;
		const mode = cleanMode(c.mode);
		if (mode) c.mode = mode; else delete c.mode;
		return c;
	};
	core.dropCurrent = function () { store.remove("current"); };

	// ------------------------------------------------------------ the beginner's tutorial
	// Its match is kept apart from the match in progress above, so taking the lesson never costs an unfinished game.
	// { done: when the guided part was finished (0: never), skip: the "first time here?" card was put away,
	//   cur: the lesson in progress - its inputs so far, whether the guide still leads, what has been explained }
	function cleanTutor(t) {
		const out = { done: 0, skip: false, cur: null };
		if (!t || typeof t !== "object") return out;
		out.done = Math.max(0, Number(t.done) || 0);
		out.skip = !!t.skip;
		const c = t.cur;
		if (c && typeof c === "object" && Array.isArray(c.journal) && c.journal.length <= 5000 && c.v === VERSION) {
			out.cur = { journal: c.journal, mode: c.mode === "free" ? "free" : "guide", page: Math.max(0, Math.floor(Number(c.page)) || 0), after: !!c.after,
				tips: Array.isArray(c.tips) ? c.tips.filter((x) => typeof x === "string").slice(0, 40) : [], t: Number(c.t) || 0, v: VERSION };
			// how long the journal was when the coach let go: nothing before that can be taken back
			if (out.cur.mode === "free") out.cur.freeAt = Number.isInteger(c.freeAt) && c.freeAt >= 0 ? Math.min(c.freeAt, c.journal.length) : c.journal.length;
		}
		return out;
	}
	core.tutor = function () { return cleanTutor(store.get("tutor", null)); };
	core.setTutor = function (patch) {
		const t = Object.assign(core.tutor(), patch);
		if (t.cur) t.cur = Object.assign({}, t.cur, { v: VERSION });
		store.set("tutor", cleanTutor(t));
		return core.tutor();
	};

	// ------------------------------------------------------------ the player's own notes on a deck
	// { "<deck id>": text }: plain text, one piece per deck, for the built-in decks and the player's own alike.
	// Line ends are kept; characters that cannot be seen are dropped; a note is at most NOTE_MAX characters.
	const NOTE_MAX = 4000, NOTES_MAX = 600;
	function cleanNote(t) {
		if (typeof t !== "string") return "";
		t = t.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n");
		t = t.replace(/^\s*\n/, "").replace(/\s+$/, "");
		return Array.from(t).slice(0, NOTE_MAX).join("");
	}
	function cleanNotes(obj) {
		const out = Object.create(null);
		if (!obj || typeof obj !== "object") return out;
		let n = 0;
		for (const k of Object.keys(obj)) {
			if (!/^\d{1,12}$/.test(k) || Number(k) <= 0 || n >= NOTES_MAX) continue;
			const t = cleanNote(obj[k]);
			if (t && !out[String(Number(k))]) { out[String(Number(k))] = t; n++; }
		}
		return out;
	}
	core.NOTE_MAX = NOTE_MAX;
	core.cleanNote = cleanNote;
	core.notes = function () { return cleanNotes(store.get("notes", null)); };
	const noteKey = function (deckId) { const n = Number(deckId); return deckId != null && deckId !== "" && Number.isInteger(n) && n > 0 && n <= 999999999999 ? String(n) : ""; };
	core.noteOf = function (deckId) { const k = noteKey(deckId); return k ? (core.notes()[k] || "") : ""; };
	// false: the device did not keep it (the note stays as it was)
	core.setNote = function (deckId, text) {
		const k = noteKey(deckId);
		if (!k) return false;
		const all = core.notes(), t = cleanNote(text);
		if (t) {
			if (!all[k] && Object.keys(all).length >= NOTES_MAX) return false;
			all[k] = t;
		} else if (all[k]) delete all[k];
		else return true;
		return store.set("notes", all);
	};

	// ------------------------------------------------------------ backup
	core.exportBackup = function () {
		return { app: "ptcgtable", version: VERSION, exported: new Date().toISOString(), imgrev: IMG_REV, userdecks: store.get("userdecks", {}), skins: store.get("skins", {}), prefs: store.get("prefs", {}), records: store.get("records", []), progress: core.progressAll(), mat: core.mats(), notes: core.notes(), back: core.back(), coin: core.coin(), coinDiy: core.coinDiy(), deckhist: core.deckHist(), gym: store.get("gym", null), cup: store.get("cup", null) };
	};
	core.importBackup = function (obj, mode) {
		if (!obj || obj.app !== "ptcgtable" || typeof obj.userdecks !== "object") throw new Error(T("不是这个工具的备份文件"));
		const clean = (v, fb) => (v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : fb);
		const decks = clean(obj.userdecks, {});
		const safeDecks = Object.create(null);
		const backupMoves = Object.create(null);                 // deck -> cards that took the place of cards that are gone
		for (const k of Object.keys(decks)) {
			if (!/^\d{1,12}$/.test(k)) continue;
			const d = decks[k];
			if (!d || !Array.isArray(d.cards)) continue;
			const read = [];
			for (const e of d.cards) {
				if (!e || typeof e.set_code !== "string" || typeof e.card_index !== "string") continue;
				const uid = e.set_code + "_" + e.card_index;
				const n = Math.max(1, Math.min(60, Math.floor(Number(e.count)) || 1));
				// a card of an earlier version that is another card now: replaced below, once the whole deck is read
				if (!data.cards[uid]) { if (Object.prototype.hasOwnProperty.call(GONE, uid) && data.cards[String(GONE[uid])]) read.push({ set_code: e.set_code, card_index: e.card_index, count: n }); continue; }
				read.push(core.makeEntry(uid, n));
			}
			const made = { cards: read };
			const moves = replaceGone(made);
			if (moves && Object.keys(moves).length) backupMoves[k] = moves;
			const cards = made.cards;
			safeDecks[k] = { id: Number(k), deck_name: String(d.deck_name || (T("卡组 {0}", k))).slice(0, 60), cards, total_cards: cards.reduce((s, e) => s + e.count, 0), deck_code: "", import_date: String(d.import_date || "").slice(0, 40), source_url: "", strategy: "", variant_name: "", updated_at: Number(d.updated_at) || 0 };
		}
		const skinsIn = clean(obj.skins, {});
		const safeSkins = Object.create(null);
		for (const dk of Object.keys(skinsIn)) {
			if (!/^\d{1,12}$/.test(dk) || !skinsIn[dk] || typeof skinsIn[dk] !== "object") continue;
			const o = Object.create(null);
			for (const uid of Object.keys(skinsIn[dk])) {
				// (a card that is gone: its pictures are wanted only where the deck held it - they are handed on below)
				const handedOn = !data.cards[uid] && !!backupMoves[dk] && Object.keys(backupMoves[dk]).some((to) => backupMoves[dk][to].some((part) => part.from === uid));
				if (!(data.cards[uid] || handedOn) || !Array.isArray(skinsIn[dk][uid])) continue;
				o[uid] = skinsIn[dk][uid].slice(0, 60).map((r) => (Array.isArray(r) && Number.isInteger(r[0]) && Number.isInteger(r[1]) ? [r[0], r[1]] : null));
			}
			safeSkins[dk] = o;
		}
		// a backup made before the pictures were renumbered (one of 1.11.0 or earlier carries no note of its revision)
		moveSkins(safeSkins, typeof obj.imgrev === "string" && /^[0-9a-f]{40}$/.test(obj.imgrev) ? obj.imgrev : FIRST_REV);
		// then the printings of cards that were replaced above (each copy keeps the picture it had)
		for (const dk of Object.keys(backupMoves)) {
			if (!safeSkins[dk]) safeSkins[dk] = Object.create(null);
			moveGoneSkins(safeSkins[dk], backupMoves[dk]);
		}
		const recs = Array.isArray(obj.records) ? obj.records.slice(0, 300).filter((r) => r && typeof r === "object").map((r) => Object.assign({ t: Number(r.t) || 0, me: Number(r.me) || 0, ai: Number(r.ai) || 0, meName: String(r.meName || "").slice(0, 60), aiName: String(r.aiName || "").slice(0, 60), win: !!r.win, turns: Number(r.turns) || 0, reason: String(r.reason || "").slice(0, 80), first: !!r.first, level: recLevel(r) }, typeof r.raw === "string" ? { raw: r.raw.slice(0, 80) } : {},
			typeof r.rid === "string" && REC_ID.test(r.rid) ? { rid: r.rid } : {})) : [];                   // (rid: the recording of the match, 2.0.0)
		// colours: from the backup itself, or (a backup of the version without colours) from its records
		let prog = cleanProgress(obj.progress);
		if (!obj.progress || typeof obj.progress !== "object") {
			prog = Object.create(null);
			for (const r of recs) {
				const k = String(r.me), i = r.level - 1;
				if (!prog[k]) prog[k] = { w: perLevel(), n: perLevel(), t: 0 };
				prog[k].n[i]++; if (r.win) prog[k].w[i]++;
				if (r.t > prog[k].t) prog[k].t = r.t;
			}
		}
		if (mode === "replace") {
			for (const k of Object.keys(userDecks)) { try { db.delete_deck(Number(k)); } catch (e) { /* ignore */ } delete userDecks[k]; }
			store.set("skins", {});
			store.set("records", []);
			store.set("progress", {});
		}
		for (const k of Object.keys(safeDecks)) { userDecks[k] = safeDecks[k]; try { db.save_deck(C.DeckData.from_dict(GD.fromJS(safeDecks[k]))); } catch (e) { /* ignore */ } }
		store.set("userdecks", userDecks);
		const skins = store.get("skins", {});
		for (const dk of Object.keys(safeSkins)) skins[dk] = Object.assign(skins[dk] || {}, safeSkins[dk]);
		store.set("skins", skins);
		const merged = core.records().concat(recs);
		const seenT = new Set();
		const uniq = merged.filter((r) => { const key = r.t + ":" + r.me + ":" + r.ai; if (seenT.has(key)) return false; seenT.add(key); return true; }).sort((a, b) => b.t - a.t).slice(0, 300);
		store.set("records", uniq);
		// merged by the larger number, so importing the same backup twice changes nothing
		const have = core.progressAll();
		for (const k of Object.keys(prog)) {
			const a = have[k] || { w: perLevel(), n: perLevel(), t: 0 }, b = prog[k];
			have[k] = { w: a.w.map((v, i) => Math.max(v, b.w[i])), n: a.n.map((v, i) => Math.max(v, b.n[i])), t: Math.max(a.t, b.t) };
		}
		store.set("progress", have);
		if (obj.prefs && typeof obj.prefs === "object" && mode === "replace") {
			const p = {};
			if (typeof obj.prefs.imgBase === "string" && /^https:\/\/[A-Za-z0-9.\-]+\/[^\s"'<>]*$/.test(obj.prefs.imgBase) && !isDatasetBase(obj.prefs.imgBase)) p.imgBase = obj.prefs.imgBase;
			if (typeof obj.prefs.images === "boolean") p.images = obj.prefs.images;
			if (obj.prefs.hd === true) p.hd = true;
			if (core.hdUrlOk(obj.prefs.hdUrl) && obj.prefs.hdUrl !== HD_URL) p.hdUrl = obj.prefs.hdUrl;
			if ([0, 1, 2].indexOf(obj.prefs.aiSpeed) >= 0) p.aiSpeed = obj.prefs.aiSpeed;
			if (["coin", "me", "ai"].indexOf(obj.prefs.first) >= 0) p.first = obj.prefs.first;
			if (typeof obj.prefs.confirmEnd === "boolean") p.confirmEnd = obj.prefs.confirmEnd;
			if (typeof obj.prefs.vibrate === "boolean") p.vibrate = obj.prefs.vibrate;
			if (typeof obj.prefs.anim === "boolean") p.anim = obj.prefs.anim;
			if (LEVEL_LIST.indexOf(obj.prefs.level) >= 0) p.level = obj.prefs.level;
			if (hexOk(obj.prefs.themeBg)) p.themeBg = obj.prefs.themeBg;
			if (hexOk(obj.prefs.themeAcc)) p.themeAcc = obj.prefs.themeAcc;
			if (THEMES.indexOf(obj.prefs.theme) >= 0 && obj.prefs.theme !== "dark" && (obj.prefs.theme !== "custom" || p.themeBg)) p.theme = obj.prefs.theme;
			for (const k of ["lastPlayerDeck", "lastAiDeck"]) if (Number.isInteger(obj.prefs[k]) && obj.prefs[k] >= 0) p[k] = obj.prefs[k];
			// the language belongs to whoever is looking at this device, not to the data: a backup never changes it
			if (core.lang()) p.lang = core.lang();
			if (core.prefs().zhPics === true) p.zhPics = true;                    // ... and so does which pictures go with it
			store.set("prefs", p);
		}
		// table backgrounds: the choices and the descriptions of the player's pictures. The pictures themselves are
		// not in this object; the interface puts them back and then drops what did not arrive (pruneMatImages).
		const matIn = cleanMat(obj.mat);
		if (mode === "replace") store.set("mat", matIn);
		else if (obj.mat && typeof obj.mat === "object") {
			const cur = core.mats();
			for (const im of matIn.imgs) if (!cur.imgs.some((x) => x.id === im.id) && cur.imgs.length < MAT_MAX) cur.imgs.push(im);
			for (const k of Object.keys(matIn.adj)) if (!cur.adj[k]) cur.adj[k] = matIn.adj[k];
			for (const k of Object.keys(matIn.decks)) if (!cur.decks[k]) cur.decks[k] = matIn.decks[k];
			if (!cur.cur && matIn.cur) cur.cur = matIn.cur;
			store.set("mat", cleanMat(cur));
		}
		// notes: all of the backup's when replacing; when merging, a deck without a note here takes the backup's
		const notesIn = cleanNotes(obj.notes);
		if (mode === "replace") store.set("notes", notesIn);
		else if (obj.notes && typeof obj.notes === "object") {
			const cur = core.notes();
			for (const k of Object.keys(notesIn)) if (!cur[k] && Object.keys(cur).length < NOTES_MAX) cur[k] = notesIn[k];
			store.set("notes", cur);
		}
		// the back of the cards: the backup's when replacing; when merging, only where this device has no picture of
		// its own. (Like the table backgrounds: the picture is put back by the interface, which then drops the
		// description if the picture did not arrive.)
		const backIn = cleanBack(obj.back);
		let backTaken = false;                                // the picture itself comes afterwards (inspect.js), like the pictures for the table
		if (mode === "replace") { if (backIn.pic) { store.set("back", backIn); backTaken = true; } else store.remove("back"); }
		else if (backIn.pic && !core.back().pic) { store.set("back", backIn); backTaken = true; }
		// (2.1.0) the coin: a backup that replaces brings its own (or the tool's first one); one that is merged only
		// where this device never chose
		const diyIn = obj.coinDiy ? cleanCoin(obj.coinDiy) : null;
		if (mode === "replace") { if (diyIn && diyIn.id === "diy") store.set("coindiy", diyIn); else store.remove("coindiy"); }
		else if (diyIn && diyIn.id === "diy" && !core.coinDiy()) store.set("coindiy", diyIn);
		if (mode === "replace") core.setCoin(obj.coin); else if (obj.coin && store.get("coin", null) === null) core.setCoin(obj.coin);
		core.sideImport(obj, mode === "replace");              // (2.0.0: the decks' versions, the gym challenge, tournaments)
		return { decks: Object.keys(safeDecks).length, records: recs.length, mats: core.mats().imgs.map((im) => im.id), notes: Object.keys(notesIn).length, back: backTaken };
	};
	core.clearAll = function () {
		const lang = core.lang();
		for (const k of Object.keys(userDecks)) { try { db.delete_deck(Number(k)); } catch (e) { /* ignore */ } delete userDecks[k]; }
		for (const k of ["userdecks", "skins", "prefs", "records", "current", "progress", "mat", "tutor", "look", "notes", "back", "langpic", "recs", "puzzles", "deckhist", "gym", "cup", "coin", "coindiy"]) store.remove(k);
		blobs.clear().catch(function () { /* nothing to be done */ });              // the recordings
		// The language stays (and nothing else of the settings): it belongs to whoever is looking at this device, not
		// to the data - a tool that has just deleted everything must not come back in a language its owner did not choose.
		if (lang) store.set("prefs", { lang: lang });
	};

	// ------------------------------------------------------------ which AI pilot a deck gets
	// The engine ships hand-written play styles for many archetypes. A deck gets one when the engine maps its id,
	// or when the archetype's signature Pokémon are in the list; a match on trainer names alone is ignored (measured:
	// such a pilot plays worse than the generic one). The search-based planner of the original stays off: in this
	// port it lost to the plain archetype pilot and freezes the page for seconds per turn.
	// Play styles of the engine that lost to the general style when both played the same deck against each other:
	// tools/test/pilot_pick.js, 100 decks, 16 deals per deck, each deal played twice with seats swapped (3200 games,
	// results in baseline/pilot_pick.txt). A style is listed when it won fewer than 42 in 100 of those games. Decks
	// of these styles are played with the general style.
	const GENERAL_FIRST = new Set([
		"blissey_tank", "dialga_metang", "dragapult_banette", "dragapult_charizard", "future_box", "gardevoir",
		"gouging_fire_ancient", "iron_thorns", "lost_box", "palkia_dusknoir", "regidrago",
		"v18_18000230_dragapult_charizard", "v18_800015934_tord_tera_box", "v18_800017097_no_balloon_gardevoir",
		"v18_800018105_rabsca_gardevoir", "v18_800018359_pidgeot_control", "v18_800018497_gardevoir",
		"v18_800018499_pure_dragapult", "v18_800018543_cynthias_garchomp", "v18_800018880_ethans_typhlosion",
		"v18_800033475_yanmega_dudunsparce"]);
	let registry = null;
	let pilots = null;
	const generalPilot = function () {
		if (!pilots && PilotLib) pilots = PilotLib.create(GD);
		return pilots ? new pilots.GeneralPilot() : null;
	};
	core.pilotLib = function () { if (!pilots && PilotLib) pilots = PilotLib.create(GD); return pilots; };
	// how: undefined = the deck's own style where that plays the deck better, else the general one;
	// "v1" = what version 1.0.0 did: the engine's style when it has one for the deck, else its untargeted play
	//        (a match saved by that version has to be continued this way);
	// "own" = the engine's style for the deck whenever it has one; "general" = the general one whatever the deck is;
	// "plain" = the engine's untargeted play (the last three are for comparison in tests)
	core.aiPilot = function (deck, how) {
		if (!registry) registry = new C.DeckStrategyRegistry();
		const out = { id: "", strategy: null, kind: "generic" };
		if (!deck || how === "plain") return out;
		const general = function () {
			const g = generalPilot();
			if (g) { out.id = "ptz_general"; out.strategy = g; out.kind = "general"; }
			return out;
		};
		if (how === "general") return general();
		try {
			let sid = String(C.DeckStrategyRegistry.strategy_id_for_deck_id(GD.int(deck.id)) || "");
			let mapped = sid !== "";
			if (!sid) {
				sid = String(registry.resolve_strategy_id_for_deck(deck) || "");
				if (sid) {
					const probe = registry.create_strategy_by_id(sid);
					let sig = [];
					if (sid === "gardevoir") sig = Array.from(C.DeckStrategyRegistry._GARDEVOIR_SIGNATURES || []);
					else if (probe && probe.$has_method("get_signature_names")) sig = Array.from(probe.get_signature_names() || []);
					const pokemon = new Set();
					for (const e of deck.cards) {
						if (String(e.$get("card_type", "")) !== "Pokemon") continue;
						pokemon.add(String(e.$get("name", ""))); pokemon.add(String(e.$get("name_en", "")));
					}
					pokemon.delete("");
					if (!sig.some((n) => pokemon.has(String(n)))) sid = "";
				}
			}
			if (sid && how !== "own" && how !== "v1" && GENERAL_FIRST.has(sid)) { out.own = sid; return general(); }
			if (sid) {
				const strat = registry.create_strategy_by_id(sid);
				if (strat) {
					registry._configure_strategy_from_deck(strat, deck);
					out.id = sid; out.strategy = strat; out.kind = mapped ? "tuned" : "archetype";
				}
			}
		} catch (e) { out.id = ""; out.strategy = null; out.kind = "generic"; }
		return out.strategy || how === "v1" ? out : general();
	};
	core.aiPilotKind = function (deckId) {
		const d = db.get_deck(Number(deckId));
		return core.aiPilot(d).kind;
	};

	// ------------------------------------------------------------ the computer opponent's levels
	// Every level plays the deck's play style (its own, or the general one). They differ in care (the fifth level,
	// which looks through the opponent's answer at every decision, is described where it is made: makeDeep):
	// 1 (white)   beginner: whole turns in which it forgets to attack, to use abilities or trainer cards, or to
	//             retreat; and a good part of its decisions are something other than its best idea
	// 2 (green)   casual: the same lapses, far less often
	// 3 (purple)  steady: a rare lapse
	// 4 (gold)    no lapses, and before it finishes its turn it tries the other things it could do on a copy of the
	//             table and takes the line that wins the game or takes more prize cards. The copy has every card
	//             it cannot see dealt out afresh, so it knows nothing a player in its seat would not know.
	// All of it is driven by numbers derived from the match seed, so a saved match replays the same way.
	// Measured (tools/test/ai_cmp.js, all 120 decks, mirror games, every deal played from both seats, 240 games per
	// pair): green beat white 62%, purple beat green 64%, gold beat purple 62%, gold beat white 82%; against the
	// opponent of version 1.0.0 purple won 48% and gold 64%.
	const SLOPPY = {
		1: { noAttack: 0.42, noAbility: 0.6, noTrainer: 0.55, noRetreat: 0.5, slip: 0.3 },
		2: { noAttack: 0.16, noAbility: 0.28, noTrainer: 0.24, noRetreat: 0.3, slip: 0.13 },
		3: { noAttack: 0.05, noAbility: 0.09, noTrainer: 0.07, noRetreat: 0.12, slip: 0.04 },
	};
	core.sloppy = SLOPPY;
	core.LEVELS = LEVEL_LIST.slice();
	core.levelOf = function (n) { n = Math.round(Number(n)); return LEVEL_LIST.indexOf(n) >= 0 ? n : 3; };
	function mulberry(seed) {
		let a = seed >>> 0;
		return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	}
	const kindOf = (a) => (a && GD.isDict(a) ? String(a.$get("kind", "")) : "");
	const HUMAN_SEAT = 0;
	function plainPilot(ai) {
		// generic play; never guess an archetype later from a stray card name
		ai._deck_strategy_detected = true;
		if (ai._legal_action_builder) ai._legal_action_builder._deck_strategy_detected = true;
	}
	function makeSloppy(ai, cfg, seed) {
		const rnd = mulberry(seed);
		let turn = -1, off = null;
		const legal = ai.get_legal_actions;
		ai.get_legal_actions = function (gsm) {
			const all = legal.call(this, gsm);
			const t = GD.int(gsm.game_state.turn_number);
			if (t !== turn) {
				turn = t;
				off = { attack: rnd() < cfg.noAttack, use_ability: rnd() < cfg.noAbility, play_trainer: rnd() < cfg.noTrainer, retreat: rnd() < cfg.noRetreat };
				off.granted_attack = off.attack; off.play_stadium = off.play_trainer;
			}
			return all.filter((a) => !off[kindOf(a)]);
		};
		const choose = ai._choose_best_action;
		ai._choose_best_action = function (gsm) {
			const best = choose.call(this, gsm);
			if (rnd() >= cfg.slip || !kindOf(best)) return best;
			const others = Array.from(this.get_legal_actions(gsm) || []).filter((a) => !this._actions_equivalent(a, best));
			return others.length ? others[Math.floor(rnd() * others.length)] : best;
		};
	}

	// ---- gold: try the alternatives on a copy of the table
	function simStep(bridge, gsm, ais) {
		if (bridge.has_pending_prompt()) {
			if (bridge.can_resolve_pending_prompt()) return !!bridge.resolve_pending_prompt();
			const kind = String(bridge.get_pending_prompt_type());
			const owner = GD.int(bridge.get_pending_prompt_owner());
			if (owner !== 0 && owner !== 1) return false;
			if (kind === "send_out") return !!ais[owner].$call("_run_send_out_step", bridge, gsm);
			return !!ais[owner].run_single_step(bridge, gsm);
		}
		const st = gsm.game_state;
		if (st.phase === C.GameState.GamePhase.MAIN && gsm._resolve_mid_turn_knockouts()) return true;
		const cur = st.current_player_index;
		if (ais[cur].run_single_step(bridge, gsm)) return true;
		if (st.phase === C.GameState.GamePhase.MAIN && !bridge.has_pending_prompt()) { gsm.end_turn(cur); return true; }
		return false;
	}
	function dealUnseen(gsm, pi, rnd) {
		// what this player cannot know: the order of its own deck and its face-down prizes; the other side's hand, deck and prizes
		const shuffle = function (cards) {
			const list = cards.filter((c) => c && c.card_data);
			const data = list.map((c) => c.card_data);
			for (let i = data.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = data[i]; data[i] = data[j]; data[j] = t; }
			list.forEach((c, i) => { c.card_data = data[i]; });
		};
		const me = gsm.game_state.players[pi], other = gsm.game_state.players[1 - pi];
		shuffle(Array.from(me.deck).concat(Array.from(me.prizes).filter((c) => c && !c.face_up)));
		shuffle(Array.from(other.hand).concat(Array.from(other.deck), Array.from(other.prizes).filter((c) => c && !c.face_up)));
	}
	const prizesLeft = (gsm, i) => Array.from(gsm.game_state.players[i].prizes).length;
	const isAttack = (kind) => kind === "attack" || kind === "granted_attack";
	function tableCopy(ctx, gsm, seed, pi, deal) {
		const copy = ctx.cloner.clone_gsm(gsm);
		if (deal) dealUnseen(copy, pi, mulberry(seed));
		if (copy.coin_flipper && copy.coin_flipper._rng) copy.coin_flipper._rng.seed = (seed ^ 0x51ed270b) >>> 0;
		const bridge = new C.HeadlessMatchBridge();
		bridge.$bind(copy);
		bridge.set_ai_controllers(ctx.sims[0], ctx.sims[1]);
		ctx.copies++;
		return { gsm: copy, bridge: bridge };
	}
	// answer whatever the engine asks; after an attack, go on until the turn has passed to the other side
	function settle(ctx, t, pi, attacked) {
		for (let n = 0; n < 14; n++) {
			const st = t.gsm.game_state;
			if (st.is_game_over()) return true;
			if (t.bridge.has_pending_prompt()) { if (!simStep(t.bridge, t.gsm, ctx.sims)) return false; continue; }
			if (st.phase === C.GameState.GamePhase.MAIN && t.gsm._resolve_mid_turn_knockouts()) continue;
			return true;
		}
		return !t.bridge.has_pending_prompt();
	}
	function standing(t, pi, before) {
		const st = t.gsm.game_state, over = st.is_game_over();
		const took = before[pi] - prizesLeft(t.gsm, pi), gave = before[1 - pi] - prizesLeft(t.gsm, 1 - pi);
		return (over ? (st.winner_index === pi ? 1000 : -1000) : 0) + (took - gave) * 10;
	}
	// what the rest of this turn can still bring from position t: the best of the attacks that are possible there
	function attackValue(ctx, t, pi, before, seed) {
		let best = standing(t, pi, before);
		const active = t.gsm.game_state.players[pi].active_pokemon;
		if (!active || !active.get_top_card()) return best;
		const count = Math.min(Array.from(active.get_attacks() || []).length, 4);
		for (let i = 0; i < count; i++) {
			if (!t.gsm.can_use_attack(pi, i)) continue;
			const u = tableCopy(ctx, t.gsm, (seed + 131 * (i + 1)) >>> 0, pi, false);
			if (!u.bridge._try_use_attack_with_interaction(pi, u.gsm.game_state.players[pi].active_pokemon, i) || !settle(ctx, u, pi, true)) continue;
			const v = standing(u, pi, before);
			if (v > best) best = v;
		}
		return best;
	}
	// the value of doing this legal action now (and then attacking as well as possible), or null when it cannot be tried
	function lineValue(ctx, gsm, pi, action, seed) {
		const kind = kindOf(action);
		if (kind === "end_turn") return 0;
		const me = ctx.sims[pi];
		const t = tableCopy(ctx, gsm, seed, pi, true);
		const before = [prizesLeft(t.gsm, 0), prizesLeft(t.gsm, 1)];
		if (!me._execute_action(t.bridge, t.gsm, ctx.mapper._resolve_action_for_gsm(action, t.gsm, pi))) return null;
		if (!settle(ctx, t, pi, isAttack(kind))) return null;
		const st = t.gsm.game_state;
		if (isAttack(kind) || st.is_game_over() || st.current_player_index !== pi) return standing(t, pi, before);
		return attackValue(ctx, t, pi, before, seed);
	}
	const TRY_ORDER = { attack: 0, granted_attack: 0, play_trainer: 1, use_ability: 2, retreat: 3, play_stadium: 4, attach_energy: 5, evolve: 6, attach_tool: 7 };
	function betterLine(ctx, ai, gsm, pi, best) {
		const legal = Array.from(ai.get_legal_actions(gsm) || []);
		if (legal.length > 70) return null;                    // an unusually wide position: not worth the time
		const bestIdx = legal.findIndex((a) => ai._actions_equivalent(a, best));
		if (bestIdx < 0) return null;
		const where = function (slot) {
			for (const p of gsm.game_state.players) {
				if (p.active_pokemon === slot) return "a" + p.player_index;
				const b = Array.from(p.bench).indexOf(slot);
				if (b >= 0) return "b" + p.player_index + "." + b;
			}
			return "?";
		};
		const part = (v) => (v == null ? "" : (v.card_data ? String(v.card_data.name) : (v.pokemon_stack ? where(v) : String(v))));
		const seen = new Set(), cands = [];
		legal.forEach(function (a, i) {
			const kind = kindOf(a);
			if (i === bestIdx || !(kind in TRY_ORDER)) return;
			const key = [kind, part(a.$get("card", null)), part(a.$get("target_slot", null)), part(a.$get("source_slot", null)), part(a.$get("bench_target", null)), String(a.$get("attack_index", "")), String(a.$get("ability_index", ""))].join("|");
			if (seen.has(key)) return;
			seen.add(key);
			cands.push(i);
		});
		if (!cands.length) return null;
		cands.sort((x, y) => TRY_ORDER[kindOf(legal[x])] - TRY_ORDER[kindOf(legal[y])] || x - y);
		const s1 = (ctx.seed + (++ctx.n) * 7919) >>> 0;
		const tryOne = function (i, seed) { try { return lineValue(ctx, gsm, pi, legal[i], seed); } catch (e) { return null; } };
		const base = tryOne(bestIdx, s1);
		if (base == null || base >= 1000) return null;
		let top = base, topIdx = -1;
		for (const i of cands.slice(0, ctx.width)) {
			const v = tryOne(i, s1);
			if (v != null && v > top) { top = v; topIdx = i; }
		}
		if (topIdx < 0) return null;
		// once more with the unseen cards dealt differently: a line that only works with one lucky deal is not taken
		const s2 = (s1 ^ 0x2545f491) >>> 0;
		const b2 = tryOne(bestIdx, s2), o2 = tryOne(topIdx, s2);
		if (b2 == null || o2 == null || o2 < b2) return null;
		ctx.taken++;
		return legal[topIdx];
	}
	function seatPilot(ai, pilot) {
		if (!pilot.strategy) { plainPilot(ai); return; }
		ai.set_deck_strategy(pilot.strategy);
		if (pilot.strategy.watch) pilot.strategy.watch(ai);
	}
	function makeFinisher(ai, pi, deck, seed, how) {
		const twin = function (seat) {
			const t = new C.AIOpponent();
			t.configure(seat, 1);
			seatPilot(t, seat === pi ? core.aiPilot(deck, how) : core.aiPilot(deck, how === "plain" ? "plain" : "general"));
			return t;
		};
		const ctx = { cloner: new C.GameStateCloner(), mapper: new C.MCTSPlanner(), sims: [twin(0), twin(1)], seed: seed >>> 0, n: 0, width: 10, taken: 0, looked: 0, copies: 0 };
		const choose = ai._choose_best_action;
		ai._choose_best_action = function (gsm) {
			const best = choose.call(this, gsm);
			const kind = kindOf(best);
			if (kind !== "attack" && kind !== "granted_attack" && kind !== "end_turn") return best;       // only when the turn is about to be finished
			ctx.looked++;
			let other = null;
			try { other = betterLine(ctx, this, gsm, pi, best); } catch (e) { other = null; }
			return other || best;
		};
		ai.$finisher = ctx;
	}
	// ---- the fifth level: every decision is tried out through the opponent's next turn
	// At each of its decisions it looks at what the play style would do and at the few other things the play style
	// ranks next. Each is done on a copy of the table (the cards it cannot see dealt out afresh, as for gold), and
	// the copy then plays itself on - both sides by their play styles - to the end of the opponent's next turn. The
	// tables that come of it are compared by the chance of winning from there (pilot.js, position): Prize cards
	// first, then what each side has in play and in hand. What looks clearly better than the play style's own
	// choice is tried once more on another deal of the unseen cards, and taken if it still is. So it sees what a
	// move costs in the opponent's answer - the trade of Prize cards - and not only what it brings now.
	// How much it tries is counted in copies, never in time: the same match is the same on every machine.
	// Measured: see tools/test/ai_cmp.js and the development record of 1.12.0.
	const DEEP = {
		width: 3,            // other things tried besides what the play style would do (the ones it ranks next)
		deals: 2,            // deals of the unseen cards: the first for everything, the others for what looked better
		turns: 2,            // how far a copy plays on: to the start of the turn that many turns from now
		margin: 0.04,        // how much better (in chance of winning) another line has to be to be taken
		cap: 160,            // steps one copy may take
		all: 1,              // 1: at every decision; 0: only when the turn is about to be finished (as gold)
		win: 3,              // with this many Prize cards left to take (or fewer), a turn is not finished before every line was tried for a win in it (0: never)
		ranked: 1,           // the other things in the order the play style ranks them (0: by kind, as gold)
		// what a table is worth (pilot.js, features): fitted on 1037 games of the play styles against themselves
		// (tools/ai/evaldata.js, tools/ai/fit.py)
		w: [0.1669, 0.3355, 0.8645, 0.1109, -0.0580, 0.0342, 0.2418, 0.1946, 0.2803, 0.1133, 3.0466, 0.3201, -0.0909, 0.2493, 0.0544, -0.1849, 0.3867],
	};
	core.deep = DEEP;
	// Runs fn; whatever it did to the engine's sources of randomness and to its counters is undone afterwards. A copy
	// of the table draws on them (a new table asks for random seeds, shuffles count up, cards and Pokémon get
	// numbers), and without this a match in which the looking is left out - its outcome is on record - would not
	// play the same as the match in which it was done.
	function sealed(fn) {
		const g = GD.globalRng, kept = { st: g.st, inc: g.inc, cur: g.cur, n: g.$stNum, x: g.$stExact };
		const ent = typeof GD.config.entropyGet === "function" ? GD.config.entropyGet() : null;
		const PS = C.PlayerState, shuffle = [PS._forced_shuffle_seed, PS._forced_shuffle_counter];
		const id = C.CardInstance._next_id, stamp = C.PokemonSlot._next_order_stamp;
		try { return fn(); }
		finally {
			g.st = kept.st; g.inc = kept.inc; g.cur = kept.cur; g.$stNum = kept.n; g.$stExact = kept.x;
			if (ent !== null && typeof GD.config.entropySet === "function") GD.config.entropySet(ent);
			PS._forced_shuffle_seed = shuffle[0]; PS._forced_shuffle_counter = shuffle[1];
			C.CardInstance._next_id = id; C.PokemonSlot._next_order_stamp = stamp;
		}
	}
	core.sealed = sealed;
	// the copy plays itself until the turn counter reaches `until` (or the game is over); false when it got stuck
	function playOn(ctx, t, until) {
		for (let n = 0; n < ctx.cfg.cap; n++) {
			const st = t.gsm.game_state;
			if (st.is_game_over() || GD.int(st.turn_number) >= until) return true;
			if (!simStep(t.bridge, t.gsm, ctx.sims)) return st.is_game_over();
		}
		return false;
	}
	// where doing this legal action now leads: the chance of winning from the table it comes to (null: cannot be tried)
	function deepValue(ctx, gsm, pi, action, seed) {
		const kind = kindOf(action);
		// Two players of its own for every copy. What a player remembers of a turn (what it has done already) must
		// not carry over from one copy to the next: a look that is left out because its outcome is on record
		// would otherwise change what the looks after it come to.
		ctx.sims = ctx.players();
		const t = tableCopy(ctx, gsm, seed, pi, true);
		const until = GD.int(gsm.game_state.turn_number) + ctx.cfg.turns;
		if (kind === "end_turn") t.gsm.end_turn(pi);
		else if (!ctx.sims[pi]._execute_action(t.bridge, t.gsm, ctx.mapper._resolve_action_for_gsm(action, t.gsm, pi))) return null;
		ctx.rollouts++;
		if (!playOn(ctx, t, until)) { ctx.stuck++; return null; }
		return ctx.judge.position(t.gsm, pi, ctx.cfg.w);
	}
	const DEEP_ORDER = { attack: 0, granted_attack: 0, play_trainer: 1, use_ability: 2, retreat: 3, play_stadium: 4, attach_energy: 5, evolve: 6, attach_tool: 7, play_basic_to_bench: 8, end_turn: 9 };
	// what an action is, in words that are the same in every run of the same match (cards by name, Pokémon by place)
	function actionKey(gsm, a) {
		const where = function (slot) {
			for (const p of gsm.game_state.players) {
				if (p.active_pokemon === slot) return "a" + p.player_index;
				const b = Array.from(p.bench).indexOf(slot);
				if (b >= 0) return "b" + p.player_index + "." + b;
			}
			return "?";
		};
		const part = (v) => (v == null ? "" : (v.card_data ? String(v.card_data.name) : (v.pokemon_stack ? where(v) : String(v))));
		return [kindOf(a), part(a.$get("card", null)), part(a.$get("target_slot", null)), part(a.$get("source_slot", null)), part(a.$get("bench_target", null)), String(a.$get("attack_index", "")), String(a.$get("ability_index", ""))].join("|");
	}
	const keyHash = function (k) { let h = 0; for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0; return h; };
	// One look: a generator that gives the reins back after every copy that was played on (so that a page can go
	// on drawing between them) and ends with the place in `legal` of the action to take instead of `best` - or -1.
	function* deepLook(ctx, ai, gsm, pi, best, legal, number) {
		if (legal.length > 90) return -1;                      // an unusually wide position: not worth the time
		const bestIdx = legal.findIndex((a) => ai._actions_equivalent(a, best));
		if (bestIdx < 0) return -1;
		const seen = new Set([actionKey(gsm, legal[bestIdx])]), cands = [];
		legal.forEach(function (a, i) {
			const kind = kindOf(a);
			if (i === bestIdx || !(kind in DEEP_ORDER)) return;
			const key = actionKey(gsm, a);
			if (seen.has(key)) return;
			seen.add(key);
			cands.push(i);
		});
		if (!cands.length) return -1;
		const s1 = (ctx.seed + (number + 1) * 7919) >>> 0;                // (by the number of the look, so that looks left out change nothing for the ones after them)
		// First of all, when the turn is about to be finished and the match could end in it (few Prize cards left
		// to take, or the other side down to its last Pokémon): is there a line that wins now? Every other thing
		// that can be done, each followed by the best attack - as gold tries its lines, and on two deals.
		const bestKind = kindOf(legal[bestIdx]);
		if (ctx.cfg.win && (bestKind === "attack" || bestKind === "granted_attack" || bestKind === "end_turn")) {
			const st = gsm.game_state, other = st.players[1 - pi];
			const near = Array.from(st.players[pi].prizes).length <= ctx.cfg.win || [other.active_pokemon].concat(Array.from(other.bench)).filter(Boolean).length <= 1;
			if (near) {
				const winsNow = function (i, seed) { try { return sealed(function () { ctx.sims = ctx.players(); const v = lineValue(ctx, gsm, pi, legal[i], seed); return v != null && v >= 1000; }); } catch (e) { ctx.failed++; return false; } };
				const s2 = (s1 ^ 0x2545f491) >>> 0;
				const order = [bestIdx].concat(cands.slice().sort((x, y) => DEEP_ORDER[kindOf(legal[x])] - DEEP_ORDER[kindOf(legal[y])] || x - y).slice(0, 14));
				for (const i of order) {
					if (kindOf(legal[i]) === "end_turn") continue;
					const a = winsNow(i, s1);
					yield;
					if (!a) continue;
					const b = winsNow(i, s2);
					yield;
					if (b) { ctx.wins++; return i === bestIdx ? -1 : i; }
				}
			}
		}
		// the other things in the order the play style itself ranks them (where it can say), else by kind
		const rank = new Map();
		if (ctx.cfg.ranked) {
			const strat = ai._deck_strategy;
			try {
				if (strat && strat.$has_method("score_action_absolute")) for (const i of cands) rank.set(i, Number(strat.score_action_absolute(ai._augment_action_for_scoring(gsm, legal[i]), gsm.game_state, pi)) || 0);
			} catch (e) { rank.clear(); }
		}
		cands.sort((x, y) => (rank.size ? rank.get(y) - rank.get(x) : 0) || DEEP_ORDER[kindOf(legal[x])] - DEEP_ORDER[kindOf(legal[y])] || x - y);
		const tryOne = function (i, seed) { try { return sealed(() => deepValue(ctx, gsm, pi, legal[i], seed)); } catch (e) { ctx.failed++; return null; } };
		if (ctx.cfg.study) { ctx.cfg.study({ gsm: gsm, pi: pi, legal: legal, bestIdx: bestIdx, cands: cands, tryOne: tryOne, keyOf: (a) => actionKey(gsm, a), seed: s1 }); return -1; }      // (tools/ai/regret.js)
		const base = tryOne(bestIdx, s1);
		yield;
		if (base == null) return -1;
		const first = [];
		for (const i of cands.slice(0, ctx.cfg.width)) { const v = tryOne(i, s1); yield; if (v != null) first.push([i, v]); }
		first.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
		if (!first.length || first[0][1] < base + ctx.cfg.margin) return -1;
		// what looked better (the best two) once more on other deals of the unseen cards: a line that only works
		// with one lucky deal is not taken
		let sumBase = base, n = 1;
		const tops = first.slice(0, 2).filter((x) => x[1] >= base + ctx.cfg.margin).map((x) => ({ i: x[0], sum: x[1], ok: true }));
		for (let d = 1; d < ctx.cfg.deals; d++) {
			const sd = (s1 ^ Math.imul(d, 0x2545f491)) >>> 0;
			const b = tryOne(bestIdx, sd);
			yield;
			if (b == null) return -1;
			sumBase += b; n++;
			for (const t of tops) { if (!t.ok) continue; const v = tryOne(t.i, sd); yield; if (v == null) t.ok = false; else t.sum += v; }
		}
		let pick = null;
		for (const t of tops) if (t.ok && t.sum / n >= sumBase / n + ctx.cfg.margin && (!pick || t.sum > pick.sum)) pick = t;
		if (ctx.cfg.debug) ctx.cfg.debug({ turn: GD.int(gsm.game_state.turn_number), base: actionKey(gsm, legal[bestIdx]), baseV: base, first: first.map((x) => [actionKey(gsm, legal[x[0]]), +x[1].toFixed(3)]), n: n, baseAvg: sumBase / n, tops: tops.map((t) => [actionKey(gsm, legal[t.i]), t.ok ? +(t.sum / n).toFixed(3) : null]), pick: pick ? actionKey(gsm, legal[pick.i]) : null });
		return pick ? pick.i : -1;
	}
	// ai.$deep: what the match (and the tests) can ask and tell the fifth level
	//   made   every look so far: [how many inputs of the player the match had when it was made (ctx.at()), the
	//          place of what was taken in the list of legal actions (-1: the play style's own choice), a check
	//          number of that action, a check number of everything the match's record said up to then (ctx.lines())]
	//   known  looks of an earlier run of this very match (a saved match, a step taken back): where one fits, the
	//          looking is left out and its outcome taken - sealed() sees to it that this changes nothing
	//   begin(ai, gsm) / advance()  the look for the decision that is due, a slice at a time (Match.thinkAI)
	function makeDeep(ai, pi, deck, seed, how) {
		const twin = function (seat) {
			const t = new C.AIOpponent();
			t.configure(seat, 1);
			seatPilot(t, seat === pi ? core.aiPilot(deck, how) : core.aiPilot(deck, how === "plain" ? "plain" : "general"));
			return t;
		};
		const ctx = { cloner: new C.GameStateCloner(), mapper: new C.MCTSPlanner(), sims: null, players: () => [twin(0), twin(1)], judge: generalPilot(), cfg: DEEP, seed: seed >>> 0,
			taken: 0, looked: 0, copies: 0, rollouts: 0, stuck: 0, failed: 0, spared: 0, wins: 0, made: [], known: null, job: null, at: null, lines: null, token: null };
		const choose = ai._choose_best_action;
		const wanted = (kind) => !!kind && (!!ctx.cfg.all || kind === "attack" || kind === "granted_attack" || kind === "end_turn");
		const where = () => (ctx.at ? ctx.at() : 0);
		const lines = () => (ctx.lines ? ctx.lines() : 0);
		// does a look on record belong to this very moment of the match?
		const fits = (k) => !!k && k[0] === where() && k[3] === lines();
		// the look for the decision that is due now, begun but not run: -> false when there is nothing to think about
		ctx.begin = function (self, gsm) {
			ctx.job = null;
			const best = choose.call(self, gsm);
			const job = { n: ctx.made.length, token: ctx.token ? ctx.token() : "", best: best, legal: null, gen: null, done: true, pick: -1 };
			ctx.job = job;
			if (!wanted(kindOf(best))) return false;
			const k = ctx.known ? ctx.known[job.n] : null;
			if (fits(k)) return false;                                        // on record: nothing to think about
			job.legal = Array.from(self.get_legal_actions(gsm) || []);
			job.gen = deepLook(ctx, self, gsm, pi, best, job.legal, job.n);
			job.done = false;
			return true;
		};
		// one slice of it: -> true when the look is finished
		ctx.advance = function () {
			const job = ctx.job;
			if (!job || job.done) return true;
			const r = job.gen.next();
			if (r.done) { job.done = true; job.pick = Number.isInteger(r.value) ? r.value : -1; }
			return job.done;
		};
		ai._choose_best_action = function (gsm) {
			// (a look that was begun for exactly this decision is finished here; else it is made here from the start)
			let job = ctx.job;
			if (!job || job.n !== ctx.made.length || job.token !== (ctx.token ? ctx.token() : "")) { ctx.begin(this, gsm); job = ctx.job; }
			ctx.job = null;
			const best = job.best, kind = kindOf(best);
			if (!wanted(kind)) return best;
			const at = where();
			let idx = null;
			const k = ctx.known ? ctx.known[job.n] : null;
			if (fits(k)) {
				// what an earlier run of this match came to here
				if (k[1] < 0) idx = -1;
				else { const legal = job.legal || Array.from(this.get_legal_actions(gsm) || []); job.legal = legal; if (legal[k[1]] && keyHash(actionKey(gsm, legal[k[1]])) === k[2]) idx = k[1]; }
				if (idx !== null) ctx.spared++;
			}
			if (idx === null) {
				ctx.known = null;                                                 // from here on this is another match than the one on record
				ctx.looked++;
				if (!job.gen) { job.legal = Array.from(this.get_legal_actions(gsm) || []); job.gen = deepLook(ctx, this, gsm, pi, best, job.legal, job.n); job.done = false; }
				try { while (!job.done) { const r = job.gen.next(); if (r.done) { job.done = true; job.pick = Number.isInteger(r.value) ? r.value : -1; } } } catch (e) { job.pick = -1; ctx.failed++; }
				idx = job.pick;
				if (idx >= 0) ctx.taken++;
			}
			const other = idx >= 0 ? job.legal[idx] : null;
			ctx.made.push([at, idx, other ? keyHash(actionKey(gsm, other)) : 0, lines()]);
			return other || best;
		};
		ai.$deep = ctx;
		ai.$finisher = ctx;                                                    // (the comparison tools read their counters from here)
	}
	// For the comparison tools (tools/test/ai_cmp.js --lethal): could the player in seat pi win in this very turn?
	// Every legal action is done on a copy of the table and followed by the best attack, as gold tries its lines;
	// it counts when that wins on two deals of the unseen cards. Asked under seal: asking changes nothing.
	core.winFinder = function (pi, deck, seed, how) {
		const twin = function (seat) {
			const t = new C.AIOpponent();
			t.configure(seat, 1);
			seatPilot(t, seat === pi ? core.aiPilot(deck, how) : core.aiPilot(deck, how === "plain" ? "plain" : "general"));
			return t;
		};
		const ctx = { cloner: new C.GameStateCloner(), mapper: new C.MCTSPlanner(), sims: null, seed: seed >>> 0, n: 0, copies: 0 };
		return function (ai, gsm) {
			return sealed(function () {
				const legal = Array.from(ai.get_legal_actions(gsm) || []);
				const s1 = (ctx.seed + (++ctx.n) * 7919) >>> 0, s2 = (s1 ^ 0x2545f491) >>> 0;
				for (const a of legal) {
					if (kindOf(a) === "end_turn") continue;
					let wins = true;
					for (const sd of [s1, s2]) {
						let v = null;
						ctx.sims = [twin(0), twin(1)];
						try { v = lineValue(ctx, gsm, pi, a, sd); } catch (e) { v = null; }
						if (v == null || v < 1000) { wins = false; break; }
					}
					if (wins) return true;
				}
				return false;
			});
		};
	};
	// ------------------------------------------------------------ after the match (2.0.0): a win that was there to be had
	// Could the player have won in this very turn, from the table as it stands? Everything the player could do is
	// done on a copy of the table and followed by each attack that is then possible (as gold tries its lines). A
	// line counts when it wins on the table as it really is AND on three more copies on which everything the player
	// cannot see - the opponent's hand, the order of both decks, the face-down Prize cards - is dealt out afresh, each
	// with coins of its own: so it does not hang on a card the player could not know of, nor on a coin. The choices
	// a card asks for on the way are made by the play style, as the computer would make them; a win that needs
	// another answer there is not found. What is found is a line that was there - not every line that was.
	// Asked under seal: asking changes nothing in the match.
	// -> null, or { kind, card, target, source, ability, attack, by, then: { by, attack } or null } with cards and
	//    Pokémon as card ids (what is said of it is made where it is shown)
	const WIN_DEALS = 3;
	function winContext(m) {
		if (m.$win) return m.$win;
		const twin = function (seat) {
			const t = new C.AIOpponent();
			t.configure(seat, 1);
			seatPilot(t, core.aiPilot(m.decks[seat], "general"));
			return t;
		};
		m.$win = { cloner: new C.GameStateCloner(), mapper: new C.MCTSPlanner(), sims: null, players: function () { return [twin(0), twin(1)]; }, seed: ((m.seed >>> 0) ^ 0x3c6ef372) >>> 0, n: 0, copies: 0, asked: 0, found: 0 };
		return m.$win;
	}
	const cardId = function (c) { return c && c.card_data ? String(c.card_data.get_uid()) : ""; };
	const slotId = function (s) { return s && s.get_top_card && s.get_top_card() ? cardId(s.get_top_card()) : ""; };
	// does this action, followed by the best attack, win on a copy? -> { win, by, attack } (attack -1: the action itself won)
	// A line on which a coin was flipped does not count, however it fell: the coins of the match itself are others.
	function winsOnCopy(ctx, gsm, pi, action, seed, deal) {
		const kind = kindOf(action);
		ctx.sims = ctx.players();
		const t = tableCopy(ctx, gsm, seed, pi, deal);
		let coins = 0;
		const watch = function (c) { if (c.gsm.coin_flipper && c.gsm.coin_flipper.coin_flipped) c.gsm.coin_flipper.coin_flipped.connect(function () { coins++; }); };
		watch(t);
		const turn = GD.int(t.gsm.game_state.turn_number);
		if (!ctx.sims[pi]._execute_action(t.bridge, t.gsm, ctx.mapper._resolve_action_for_gsm(action, t.gsm, pi))) return { win: false };
		if (!settle(ctx, t, pi, isAttack(kind))) return { win: false };
		const st = t.gsm.game_state;
		// (won in this very turn: a match that ends as the opponent's turn begins - its deck has run out - is won by
		// ending the turn, which is no line to be found)
		if (st.is_game_over()) return { win: st.winner_index === pi && coins === 0 && GD.int(st.turn_number) === turn, by: "", attack: -1 };
		if (isAttack(kind) || st.current_player_index !== pi) return { win: false };
		const active = st.players[pi].active_pokemon;
		if (!active || !active.get_top_card()) return { win: false };
		const count = Math.min(Array.from(active.get_attacks() || []).length, 4);
		for (let i = 0; i < count; i++) {
			if (!t.gsm.can_use_attack(pi, i)) continue;
			const u = tableCopy(ctx, t.gsm, (seed + 131 * (i + 1)) >>> 0, pi, false);
			const before = coins;
			watch(u);
			if (!u.bridge._try_use_attack_with_interaction(pi, u.gsm.game_state.players[pi].active_pokemon, i) || !settle(ctx, u, pi, true)) { coins = before; continue; }
			const s2 = u.gsm.game_state;
			if (s2.is_game_over() && s2.winner_index === pi && coins === 0 && GD.int(s2.turn_number) === turn) return { win: true, by: slotId(active), attack: i };
			coins = before;
		}
		return { win: false };
	}
	core.winLine = function (m) {
		if (!m || !m.myTurn || !m.myTurn() || m.error) return null;
		const ctx = winContext(m), gsm = m.gsm, pi = 0;
		ctx.asked++;
		let out = null;
		try {
			out = sealed(function () {
				const lister = ctx.players()[pi];
				const legal = Array.from(lister.get_legal_actions(gsm) || []);
				const seen = new Set(), cands = [];
				for (const a of legal) {
					const kind = kindOf(a);
					if (kind === "end_turn" || !(kind in DEEP_ORDER)) continue;
					const key = actionKey(gsm, a);
					if (seen.has(key)) continue;
					seen.add(key);
					cands.push(a);
				}
				cands.sort(function (x, y) { return DEEP_ORDER[kindOf(x)] - DEEP_ORDER[kindOf(y)]; });
				const s0 = (ctx.seed + (++ctx.n) * 7919) >>> 0;
				for (const a of cands.slice(0, 60)) {
					let first = null, ok = true;
					for (let d = 0; d <= WIN_DEALS && ok; d++) {
						let r = null;
						try { r = winsOnCopy(ctx, gsm, pi, a, (s0 ^ Math.imul(d, 0x2545f491)) >>> 0, d > 0); } catch (e) { r = null; }
						if (!r || !r.win) ok = false; else if (d === 0) first = r;
					}
					if (!ok) continue;
					const kind = kindOf(a), act = gsm.game_state.players[pi].active_pokemon;
					return { kind: kind, card: cardId(a.$get("card", null)), target: slotId(a.$get("target_slot", null)) || slotId(a.$get("bench_target", null)), source: slotId(a.$get("source_slot", null)),
						ability: kind === "use_ability" ? GD.int(a.$get("ability_index", -1)) : -1, attack: isAttack(kind) ? GD.int(a.$get("attack_index", -1)) : -1, by: isAttack(kind) ? slotId(act) : "",
						then: first && first.attack >= 0 ? { by: first.by, attack: first.attack } : null };
				}
				return null;
			});
		} catch (e) { out = null; }
		if (out) ctx.found++;
		return out;
	};
	// is the match near enough to its end for a win in this turn to be worth looking for? (few Prize cards left to
	// take, or the other side down to its last Pokémon)
	core.winNear = function (m) {
		const st = m.gsm.game_state, me = st.players[0], other = st.players[1];
		return Array.from(me.prizes).length <= 3 || [other.active_pokemon].concat(Array.from(other.bench)).filter(function (s) { return s && s.get_top_card(); }).length <= 1;
	};
	// ------------------------------------------------------------ after the match (2.0.0): what a recording shows
	// A recording is gone through once more, input by input, and at each decision of the player in their own turn
	// the table is looked at:
	//   missed   turns in which the player could have won on the spot and the match went on (core.winLine; the first
	//            moment of the turn at which the line was there): { turn, cut, line }
	//   slips    things that are simply so, whatever one thinks of them: the turn was ended with Energy in hand that
	//            could have been attached ("energy"), with an attack that could have been used ("attack"), with an
	//            attack that was expected to knock out ("ko"); an attack was used while another one was expected to
	//            knock out ("weaker"): { turn, cut, kind }
	//   turns    how many turns the player had; attached: in how many of them Energy was attached; attacked: in how
	//            many an attack was used
	// It is done a slice at a time, so that a page stays alive: step(ms) works for about that long and says whether
	// it is through; report is filled as it goes and complete then. cancel() gives the match it plays on back.
	// (One match at a time: nothing else may run a match while this is not through or cancelled.)
	core.analyze = function (rec) {
		const b = rec.body, J = b.journal;
		const rep = { id: String(b.id || ""), v: VERSION, inputs: J.length, done: 0, fits: true, turns: 0, attached: 0, attacked: 0, missed: [], slips: [], looked: 0, ms: 0 };
		let m = null, i = 0, over = false, cur = null;
		const close = function (wonNow) {
			if (!cur) return;
			rep.turns++;
			if (cur.attached) rep.attached++;
			if (cur.attacked) rep.attacked++;
			if (cur.win && !wonNow) rep.missed.push({ turn: cur.turn, cut: cur.win.cut, line: cur.win.line });
			for (const s of cur.slips) rep.slips.push(s);
			cur = null;
		};
		const finish = function () { if (over) return; over = true; rep.done = i; if (m) { try { m.dispose(); } catch (e) { /* ignore */ } m = null; } };
		try {
			m = new core.Match({ playerDeck: b.me, aiDeck: b.ai, decks: rec.decks, seed: b.seed, first: b.first, level: b.level, legacy: !!b.legacy, looks: b.looks });
			m.start();
		} catch (e) { rep.fits = false; finish(); }
		const one = function () {
			if (over) return true;
			let p = null;
			try { p = m.pending(); } catch (e) { m.error = e; }
			if (m.error) { rep.fits = false; close(false); finish(); return true; }
			const st = m.gsm.game_state, turn = GD.int(st.turn_number);
			// (the match ended in the player's favour in the turn that is still open - or as the next one began, before the
			// opponent did anything: its deck had run out. Either way the player won there and then.)
			if (p.type === "over") { close(!!m.over && m.over.winner === HUMAN_SEAT && !!cur && (cur.turn === turn || cur.turn + 1 === turn)); finish(); return true; }
			if (cur && (turn !== cur.turn || st.current_player_index !== HUMAN_SEAT)) close(false);
			if (p.type === "ai") { if (i >= J.length || !m.stepAI()) { close(false); finish(); return true; } return false; }
			if (i >= J.length) { close(false); finish(); return true; }
			const e = J[i];
			if (p.type === "main") {
				if (!cur) cur = { turn: turn, attached: false, attacked: false, win: null, slips: [] };
				const kind = e[0] === "a" ? String(e[2]).split("|")[0] : "";
				try {
					if (!cur.win && core.winNear(m)) { rep.looked++; const line = core.winLine(m); if (line) cur.win = { cut: i, line: line }; }
					if (kind === "attach_energy") cur.attached = true;
					if (kind === "end_turn" || kind === "attack" || kind === "granted_attack") {
						const infos = m.attackInfo(), sure = infos.some(function (a) { return a.can && a.ko === 1; });
						if (kind === "end_turn") {
							if (!st.energy_attached_this_turn && m.legal().some(function (a) { return a.kind === "attach_energy"; })) cur.slips.push({ turn: turn, cut: i, kind: "energy" });
							if (sure) cur.slips.push({ turn: turn, cut: i, kind: "ko" });
							else if (infos.some(function (a) { return a.can; })) cur.slips.push({ turn: turn, cut: i, kind: "attack" });
						} else {
							cur.attacked = true;
							const idx = kind === "attack" ? Number(String(e[2]).split("|")[4]) : -1;
							const used = infos.find(function (a) { return a.index === idx; });
							if (sure && used && !used.ko) cur.slips.push({ turn: turn, cut: i, kind: "weaker" });
						}
					}
				} catch (x) { /* what cannot be looked at is passed over */ }
			}
			const was = m.replaying;
			m.replaying = true;
			let ok = false;
			try { ok = m.feed(e); } catch (x) { ok = false; } finally { m.replaying = was; }
			if (!ok) { rep.fits = false; close(false); finish(); return true; }
			i++;
			rep.done = i;
			return false;
		};
		return {
			report: rep,
			step: function (ms) {
				const t0 = Date.now(), end = t0 + (Number(ms) || 0);
				do { if (one()) break; } while (Date.now() < end);
				rep.ms += Date.now() - t0;
				return over;
			},
			progress: function () { return [i, J.length]; },
			cancel: function () { finish(); },
		};
	};
	// the computer player for one seat: { ai, pilot, level }
	core.makeAI = function (seat, deck, level, seed, how) {
		if (level === 5) {
			// the play style without lapses, and a look at every decision
			const ai5 = new C.AIOpponent();
			ai5.configure(seat, 1);
			const pilot5 = core.aiPilot(deck, how);
			seatPilot(ai5, pilot5);
			makeDeep(ai5, seat, deck, ((Number(seed) >>> 0) ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0, how);
			return { ai: ai5, pilot: pilot5, level: 5 };
		}
		level = level === 0 ? 0 : core.levelOf(level);            // 0: the play style alone, no lapses and no look-ahead (tests)
		const ai = new C.AIOpponent();
		ai.configure(seat, 1);
		const pilot = core.aiPilot(deck, how);
		seatPilot(ai, pilot);
		const s = ((Number(seed) >>> 0) ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0;
		if (SLOPPY[level]) makeSloppy(ai, SLOPPY[level], s);
		if (level === 4) makeFinisher(ai, seat, deck, s, how);
		return { ai, pilot, level };
	};

	core.Match = makeMatchClass(core);

	// ------------------------------------------------------------ undo: the match as it was before the player's last step
	// The old match is given up and the same match (decks, seed, level) is played again from its journal up to where
	// that step began; then the opponent moves on, unseen, to the decision the player was facing there. Every draw and
	// coin comes out as it did (the seed), and the opponent decides as it did. Nothing is carried over from the old
	// match but its journal: what comes of it is exactly what loading the saved match would give - so a match that
	// was stepped back in is still nothing but its seed and its journal. (Noting what the gold level's look-ahead
	// came to, to spare it on the way back, was tried and dropped: a look leaves traces in the engine's sources of
	// randomness, and a match with looks left out no longer played the same from its journal. The fifth level's
	// looks leave none - sealed() - and what they came to is carried along: see makeDeep.)
	// `cut`: where to stop instead of the last step (a match that broke; the tests).
	// Returns { match, cut, what: { kind, name }, complete } - or null when there is no step to take back (the match
	// given in is then untouched). Throws when the match cannot be set up again; the old one is gone by then.
	core.rewind = function (m, cut) {
		const last = m.lastStep();
		if (cut == null) { if (!last) return null; cut = last.cut; }
		cut = Math.max(0, Math.min(m.journal.length, Math.floor(Number(cut)) || 0));
		const journal = m.journal.slice(0, cut);
		const opts = Object.assign({}, m.opts, { seed: m.seed });
		// the fifth level: what its looks came to up to there holds for the match that is played again (a look made
		// after the step that is taken back does not)
		const looks = m.looks();
		if (looks) opts.looks = looks.filter((l) => l[0] <= cut); else delete opts.looks;
		m.dispose();
		const m2 = new core.Match(opts);
		try {
			m2.start();
			const r = m2.replay(journal);
			m2.catchUp();
			return { match: m2, cut: cut, what: last && last.cut === cut ? { kind: last.kind, name: last.name } : { kind: "", name: "" }, complete: r.complete };
		} catch (e) { m2.dispose(); throw e; }
	};
	// The record written when a match ended is taken back (the match goes on after an undo): the record itself, and
	// what it added to the deck's colours - one game, one win if it was one, no more than that, so that whatever
	// else happened to the colours in between stays. `mark`: what core.recordMark() returned just before the record
	// was written (the things that cannot be worked out afterwards: when the deck was last used, whether it had an
	// entry, whether there was a list of records at all, the oldest record if the new one pushed it off the end).
	core.recordMark = function (deckId) {
		const k = String(Number(deckId)), e = store.get("progress", null), list = core.records();
		return { deck: k, had: !!e, was: !!(e && e[k]), t: e && e[k] ? Number(e[k].t) || 0 : 0, none: store.get("records", null) === null, tail: list.length >= REC_MAX ? list[list.length - 1] : null, side: sideMark() };
	};
	core.takeBackRecord = function (rec, mark) {
		if (!rec) return false;
		const list = core.records();
		const i = list.findIndex((r) => r.t === rec.t && r.me === rec.me && r.ai === rec.ai);
		if (i < 0) return false;                                // cleared or replaced in the meantime: nothing of it is left to take back
		list.splice(i, 1);
		if (mark && mark.side) sideBack(mark.side);             // (2.0.0: the deck's versions, the gym challenge, the tournament - as they were before the result)
		if (mark && mark.tail && list.length < REC_MAX) list.push(mark.tail);
		if (!list.length && mark && mark.none) store.remove("records"); else store.set("records", list);
		if (mark && !mark.had) { store.remove("progress"); return true; }       // there was no store of colours: it is made from the records when next asked for
		const all = core.progressAll();
		const k = String(Number(rec.me)), lv = recLevel(rec) - 1, e = all[k];
		if (e) {
			e.n[lv] = Math.max(0, e.n[lv] - 1);
			if (rec.win) e.w[lv] = Math.max(0, e.w[lv] - 1);
			if (mark) e.t = mark.t;
			if (mark && !mark.was && !e.n.some(Boolean) && !e.w.some(Boolean)) delete all[k];
			store.set("progress", all);
		}
		return true;
	};

	// ------------------------------------------------------------ recordings of finished matches (2.0.0)
	// A finished match is its two decks, its seed and the inputs of the player (at the fifth level also what the
	// opponent's looks came to): a few kilobytes. Every match that goes into the records is kept this way, so that
	// it can be watched again step by step and played on from any step. The recordings do not go into the browser's
	// small store for settings. A list of them does - "recs": [{ id, t, d: [the two decks] }], newest first, REC_KEEP
	// at most - and the recordings themselves lie in the store for larger things (opts.blobs; the page gives the
	// browser's cache storage), each under "r/<id>", with the decks they were played with under "d/<a number made
	// of the deck's text>": a deck is kept once however many recordings were played with it, and exactly as it was
	// (the deck of that name may be another by now, or gone).
	// A recording: { id, v: the version that made it, t, me, ai: the decks' numbers, d: the two decks in the store,
	// names, seed, first, level (or legacy), journal, looks (fifth level), gaveUp, res: { win, turns, raw },
	// end: [how many lines the record of the match had, a number made of them] }. `end` is what a recording is held
	// against when it is played again: the same lines must have been written by then.
	const REC_KEEP = 200;
	core.REC_KEEP = REC_KEEP;
	core.blobs = blobs;
	const REC_ID = /^[a-z0-9]{1,14}-[a-z0-9]{1,8}$/, DECK_KEY = /^[a-z0-9]{3,40}$/;
	function textKey(s) {
		let h1 = 0x811c9dc5, h2 = 5381;
		for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = (Math.imul(h2, 33) + c) | 0; }
		return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36);
	}
	function cleanRecList(l) {
		const out = [], seen = new Set();
		for (const x of Array.isArray(l) ? l : []) {
			if (!x || typeof x.id !== "string" || !REC_ID.test(x.id) || seen.has(x.id)) continue;
			seen.add(x.id);
			out.push({ id: x.id, t: Number(x.t) || 0, d: (Array.isArray(x.d) ? x.d : []).filter(function (k) { return typeof k === "string" && DECK_KEY.test(k); }).slice(0, 2) });
		}
		return out;
	}
	// a recording as it must be to be played (null: not one) - whatever a store or a backup file holds is looked at first
	function cleanRec(b) {
		if (!b || typeof b !== "object" || typeof b.id !== "string" || !REC_ID.test(b.id)) return null;
		if (!Number.isInteger(b.seed) || ["coin", "me", "ai"].indexOf(b.first) < 0) return null;
		if (!Array.isArray(b.journal) || b.journal.length > 20000 || !b.journal.every(function (e) { return Array.isArray(e) && (e[0] === "a" || e[0] === "p") && e.length === 3; })) return null;
		if (!Array.isArray(b.d) || b.d.length !== 2 || !b.d.every(function (k) { return typeof k === "string" && DECK_KEY.test(k); })) return null;
		const out = { id: b.id, v: String(b.v || ""), t: Number(b.t) || 0, me: Number(b.me) || 0, ai: Number(b.ai) || 0, d: b.d.slice(), names: [String((b.names || [])[0] || ""), String((b.names || [])[1] || "")],
			seed: b.seed, first: b.first, journal: JSON.parse(JSON.stringify(b.journal)),
			res: { win: !!(b.res && b.res.win), turns: Math.max(0, Math.floor(Number(b.res && b.res.turns)) || 0), raw: String((b.res && b.res.raw) || "") },
			end: Array.isArray(b.end) && b.end.length === 2 && b.end.every(Number.isInteger) ? b.end.slice() : null };
		if (LEVEL_LIST.indexOf(b.level) >= 0) out.level = b.level; else out.legacy = true;
		if (out.level === 5 && Array.isArray(b.looks) && b.looks.length <= 20000 && b.looks.every(function (l) { return Array.isArray(l) && l.length === 4 && l.every(Number.isInteger); })) out.looks = b.looks.map(function (l) { return l.slice(); });
		if (b.gaveUp) out.gaveUp = true;
		return out;
	}
	core.cleanRec = cleanRec;
	core.recList = function () { return cleanRecList(store.get("recs", [])); };
	core.recHas = function (id) { return typeof id === "string" && id !== "" && core.recList().some(function (x) { return x.id === id; }); };
	// What a match that has ended leaves behind, ready to be stored: { id, body, decks: { key: deck } } - or null
	// (not ended, or one of its decks is not to be had). `t`: the time the record of the match carries.
	core.recMake = function (m, t) {
		const res = m && m.result ? m.result() : null;
		if (!res) return null;
		const decks = {}, d = [];
		for (let i = 0; i < 2; i++) {
			const json = m.opts.decks && m.opts.decks[i] ? m.opts.decks[i] : core.deckJson(i === 0 ? m.opts.playerDeck : m.opts.aiDeck);
			if (!json) return null;
			const text = JSON.stringify(json), key = textKey(text);
			decks[key] = JSON.parse(text);
			d.push(key);
		}
		const when = Number(t) || Date.now();
		const body = { id: Math.floor(when).toString(36) + "-" + Math.floor(Math.random() * 1679616).toString(36), v: VERSION, t: when, me: Number(m.opts.playerDeck), ai: Number(m.opts.aiDeck), d: d,
			names: m.deckNames ? [String(m.deckNames[0]), String(m.deckNames[1])] : ["", ""], seed: m.seed, first: m.opts.first, journal: JSON.parse(JSON.stringify(m.journal)),
			res: { win: !!res.win, turns: res.turns, raw: String(res.reason || "") }, end: [m.logCount | 0, m.logSum | 0] };
		if (m.opts.legacy) body.legacy = true; else body.level = m.level;
		const looks = m.looks();
		if (looks && looks.length) body.looks = looks;
		if (m.gaveUp) body.gaveUp = true;
		return { id: body.id, body: body, decks: decks };
	};
	// the recordings given up (their entries of the list) leave the store, and so do decks that neither a recording
	// nor a position kept to be played again (see below) is left of; `pre`: "r/" for recordings, "p/" for positions
	function recPrune(gone, pre) {
		const used = new Set(), dels = [];
		for (const x of core.recList()) for (const k of x.d) used.add(k);
		for (const x of core.puzzles()) for (const k of x.d) used.add(k);
		for (const x of gone) { dels.push(blobs.del((pre || "r/") + x.id)); for (const k of x.d || []) if (!used.has(k)) { used.add(k); dels.push(blobs.del("d/" + k)); } }
		return Promise.all(dels).then(function () { return true; }, function () { return false; });
	}
	// -> a promise of true when the recording is in the store (false: it could not be kept beyond this visit, or not at all)
	core.recSave = function (made) {
		if (!made || !made.body) return Promise.resolve(false);
		let kept = true;
		const puts = Object.keys(made.decks).map(function (k) {
			return blobs.has("d/" + k).then(function (there) { return there || blobs.put("d/" + k, JSON.stringify(made.decks[k])); }).then(function (ok) { if (ok === false) kept = false; });
		});
		return Promise.all(puts).then(function () { return blobs.put("r/" + made.id, JSON.stringify(made.body)); }).then(function (ok) {
			if (ok === false) kept = false;
			const list = core.recList().filter(function (x) { return x.id !== made.id; });
			list.push({ id: made.id, t: made.body.t, d: made.body.d.slice() });
			list.sort(function (a, b) { return b.t - a.t; });
			const gone = list.splice(REC_KEEP);
			store.set("recs", list);
			return recPrune(gone).then(function () { return kept; });
		}).catch(function () { return false; });
	};
	// -> a promise of { body, decks: [the player's, the opponent's] }, or of null when it is not (or no longer) to be had
	core.recLoad = function (id) {
		if (typeof id !== "string" || !REC_ID.test(id)) return Promise.resolve(null);
		return blobs.get("r/" + id).then(function (text) {
			const body = text ? cleanRec(JSON.parse(text)) : null;
			if (!body) return null;
			return Promise.all(body.d.map(function (k) { return blobs.get("d/" + k); })).then(function (texts) {
				if (texts.some(function (x) { return !x; })) return null;
				const decks = texts.map(function (x) { return JSON.parse(x); });
				return deckPairOk(decks) ? { body: body, decks: decks } : null;
			});
		}).catch(function () { return null; });
	};
	core.recDrop = function (id) {
		const list = core.recList(), gone = list.filter(function (x) { return x.id === id; });
		if (!gone.length) return Promise.resolve(false);
		store.set("recs", list.filter(function (x) { return x.id !== id; }));
		return recPrune(gone);
	};
	// (the positions kept to be played again stay, with their decks)
	core.recClear = function () {
		const gone = core.recList();
		store.remove("recs");
		return recPrune(gone);
	};
	// all of them, for a backup file: { list: [recording, ...], decks: { key: deck }, puzzles: [position, ...] }
	core.recExport = function () {
		const out = { list: [], decks: {}, puzzles: [] };
		let chain = Promise.resolve();
		for (const x of core.recList()) {
			chain = chain.then(function () { return core.recLoad(x.id); }).then(function (r) {
				if (!r) return;
				out.list.push(r.body);
				r.body.d.forEach(function (k, i) { out.decks[k] = r.decks[i]; });
			});
		}
		for (const x of core.puzzles()) {
			chain = chain.then(function () { return core.puzzleLoad(x.id); }).then(function (r) {
				if (!r) return;
				out.puzzles.push(Object.assign({}, r.body, { tries: x.tries, solved: x.solved, last: x.last }));
				r.body.d.forEach(function (k, i) { out.decks[k] = r.decks[i]; });
			});
		}
		return chain.then(function () { return out; });
	};
	// the recordings of a backup file join the ones here (one that is here already stays as it is) -> a promise of how many came
	core.recImport = function (obj) {
		const bodies = [], decks = obj && obj.decks && typeof obj.decks === "object" ? obj.decks : {};
		for (const b of obj && Array.isArray(obj.list) ? obj.list.slice(0, 2000) : []) {
			const c = cleanRec(b);
			if (c && !core.recHas(c.id) && c.d.every(function (k) { const d = decks[k]; return !!d && typeof d === "object" && Array.isArray(d.cards) && textKey(JSON.stringify(d)) === k; })) bodies.push(c);
		}
		bodies.sort(function (a, b) { return a.t - b.t; });                    // the oldest first: the newest are the ones that stay when there are too many
		let chain = Promise.resolve(), n = 0;
		for (const c of bodies) {
			const dk = {};
			for (const k of c.d) dk[k] = decks[k];
			chain = chain.then(function () { return core.recSave({ id: c.id, body: c, decks: dk }); }).then(function () { if (core.recHas(c.id)) n++; });
		}
		// (the positions kept to be played again come along: core.puzzleImport says how many)
		return chain.then(function () { return core.puzzleImport(obj); }).then(function () { return n; });
	};

	// ------------------------------------------------------------ positions to be played again (2.0.0)
	// A turn in which the player could have won on the spot and did not (core.analyze finds them) is kept as a
	// position of its own: the match up to the moment the winning line was there - its decks, its seed, the inputs
	// up to then - and the line that was found. It can be set up on the table again and again: win in this turn.
	// Kept like the recordings: a list in the small store ("puzzles": [{ id, t, d, turn, names, level, tries,
	// solved, last }], newest first, PUZ_KEEP at most), the positions themselves in the store for larger things
	// ("p/<id>"), their decks beside those of the recordings. A position stands on its own: the recording it was
	// found in may be long gone.
	const PUZ_KEEP = 60;
	core.PUZ_KEEP = PUZ_KEEP;
	const PUZ_ID = /^[a-z0-9]{1,14}-[a-z0-9]{1,8}-[0-9]{1,5}$/;
	const cleanLine = function (l) {
		const s = function (v) { return typeof v === "string" && /^[A-Za-z0-9._ -]{0,40}$/.test(v) ? v : ""; }, n = function (v) { return Number.isInteger(v) && v >= -1 && v < 20 ? v : -1; };
		if (!l || typeof l !== "object") return null;
		return { kind: s(l.kind), card: s(l.card), target: s(l.target), source: s(l.source), ability: n(l.ability), attack: n(l.attack), by: s(l.by), then: l.then && typeof l.then === "object" ? { by: s(l.then.by), attack: n(l.then.attack) } : null };
	};
	function cleanPuzzle(b) {
		if (!b || typeof b !== "object" || typeof b.id !== "string" || !PUZ_ID.test(b.id)) return null;
		const rec = cleanRec(Object.assign({}, b, { id: "a-a" }));                 // (the same things a recording must have: seed, decks, inputs)
		const line = cleanLine(b.line);
		if (!rec || !line || !line.kind) return null;
		const out = { id: b.id, v: rec.v, t: rec.t, rid: typeof b.rid === "string" && REC_ID.test(b.rid) ? b.rid : "", turn: Math.max(0, Math.floor(Number(b.turn)) || 0), me: rec.me, ai: rec.ai, d: rec.d, names: rec.names, seed: rec.seed, first: rec.first, journal: rec.journal, line: line };
		if (rec.legacy) out.legacy = true; else out.level = rec.level;
		if (rec.looks) out.looks = rec.looks;
		return out;
	}
	function cleanPuzzleList(l) {
		const out = [], seen = new Set();
		for (const x of Array.isArray(l) ? l : []) {
			if (!x || typeof x.id !== "string" || !PUZ_ID.test(x.id) || seen.has(x.id)) continue;
			seen.add(x.id);
			out.push({ id: x.id, t: Number(x.t) || 0, d: (Array.isArray(x.d) ? x.d : []).filter(function (k) { return typeof k === "string" && DECK_KEY.test(k); }).slice(0, 2), turn: Math.max(0, Math.floor(Number(x.turn)) || 0),
				names: [String((x.names || [])[0] || "").slice(0, 60), String((x.names || [])[1] || "").slice(0, 60)], level: LEVEL_LIST.indexOf(x.level) >= 0 ? x.level : 3,
				tries: Math.max(0, Math.floor(Number(x.tries)) || 0), solved: Math.max(0, Math.floor(Number(x.solved)) || 0), last: Number(x.last) || 0 });
		}
		return out;
	}
	core.puzzles = function () { return cleanPuzzleList(store.get("puzzles", [])); };
	core.puzzleHas = function (id) { return core.puzzles().some(function (x) { return x.id === id; }); };
	// A position is made of a recording ({ body, decks }) and what the analysis found ({ turn, cut, line }), and kept.
	// -> a promise of its id, or of "" when it could not be kept. One that is kept already is left as it is.
	core.puzzleAdd = function (rec, miss) {
		if (!rec || !rec.body || !miss || !miss.line) return Promise.resolve("");
		const b = rec.body, cut = Math.max(0, Math.min(b.journal.length, Math.floor(Number(miss.cut)) || 0));
		const id = String(b.id) + "-" + cut;
		if (!PUZ_ID.test(id)) return Promise.resolve("");
		if (core.puzzleHas(id)) return Promise.resolve(id);
		const body = cleanPuzzle({ id: id, v: VERSION, t: b.t, rid: b.id, turn: miss.turn, me: b.me, ai: b.ai, d: b.d, names: b.names, seed: b.seed, first: b.first, level: b.level, legacy: b.legacy,
			journal: b.journal.slice(0, cut), looks: b.looks ? b.looks.filter(function (l) { return l[0] <= cut; }) : undefined, line: miss.line, res: {} });
		if (!body) return Promise.resolve("");
		const puts = body.d.map(function (k, i) { return blobs.has("d/" + k).then(function (there) { return there || blobs.put("d/" + k, JSON.stringify(rec.decks[i])); }); });
		return Promise.all(puts).then(function () { return blobs.put("p/" + id, JSON.stringify(body)); }).then(function () {
			const list = core.puzzles().filter(function (x) { return x.id !== id; });
			list.push({ id: id, t: body.t, d: body.d.slice(), turn: body.turn, names: body.names, level: body.legacy ? 3 : body.level, tries: 0, solved: 0, last: 0 });
			list.sort(function (x, y) { return y.t - x.t || (x.id < y.id ? -1 : 1); });
			// too many: the ones solved longest ago go first, then the oldest
			let gone = [];
			if (list.length > PUZ_KEEP) {
				const order = list.slice().sort(function (x, y) { return (y.solved > 0 ? 1 : 0) - (x.solved > 0 ? 1 : 0) || x.t - y.t; });
				gone = order.slice(0, list.length - PUZ_KEEP);
			}
			const out = list.filter(function (x) { return gone.indexOf(x) < 0; });
			store.set("puzzles", out);
			return recPrune(gone, "p/").then(function () { return core.puzzleHas(id) ? id : ""; });
		}).catch(function () { return ""; });
	};
	// -> a promise of { body, decks }, or of null
	core.puzzleLoad = function (id) {
		if (typeof id !== "string" || !PUZ_ID.test(id)) return Promise.resolve(null);
		return blobs.get("p/" + id).then(function (text) {
			const body = text ? cleanPuzzle(JSON.parse(text)) : null;
			if (!body) return null;
			return Promise.all(body.d.map(function (k) { return blobs.get("d/" + k); })).then(function (texts) {
				if (texts.some(function (x) { return !x; })) return null;
				const decks = texts.map(function (x) { return JSON.parse(x); });
				return deckPairOk(decks) ? { body: body, decks: decks } : null;
			});
		}).catch(function () { return null; });
	};
	// a try at it is noted: how often it was tried, how often solved, when last
	core.puzzleNote = function (id, solved) {
		const list = core.puzzles(), x = list.find(function (p) { return p.id === id; });
		if (!x) return null;
		x.tries++;
		if (solved) x.solved++;
		x.last = Date.now();
		store.set("puzzles", list);
		return x;
	};
	core.puzzleDrop = function (id) {
		const list = core.puzzles(), gone = list.filter(function (x) { return x.id === id; });
		if (!gone.length) return Promise.resolve(false);
		store.set("puzzles", list.filter(function (x) { return x.id !== id; }));
		return recPrune(gone, "p/");
	};
	core.puzzleClear = function () {
		const gone = core.puzzles();
		store.remove("puzzles");
		return recPrune(gone, "p/");
	};
	// the positions of a backup file (obj.puzzles, with obj.decks) join the ones here -> a promise of how many came
	core.puzzleImport = function (obj) {
		const decks = obj && obj.decks && typeof obj.decks === "object" ? obj.decks : {};
		const list = obj && Array.isArray(obj.puzzles) ? obj.puzzles.slice(0, 500) : [];
		let chain = Promise.resolve(), n = 0;
		for (const raw of list) {
			const c = cleanPuzzle(raw);
			if (!c || core.puzzleHas(c.id) || !c.d.every(function (k) { const d = decks[k]; return !!d && typeof d === "object" && Array.isArray(d.cards) && textKey(JSON.stringify(d)) === k; })) continue;
			chain = chain.then(function () {
				// (kept through puzzleAdd, so that the list and the store agree: a recording is made up for it to be cut from)
				const rec = { body: Object.assign({}, c, { id: c.id.slice(0, c.id.lastIndexOf("-")), res: {} }), decks: c.d.map(function (k) { return decks[k]; }) };
				return core.puzzleAdd(rec, { turn: c.turn, cut: c.journal.length, line: c.line });
			}).then(function (id) {
				if (!id) return;
				n++;
				const all = core.puzzles(), x = all.find(function (p) { return p.id === id; });
				if (x) { x.tries = Math.max(0, Math.floor(Number(raw.tries)) || 0); x.solved = Math.min(x.tries, Math.max(0, Math.floor(Number(raw.solved)) || 0)); x.last = Number(raw.last) || 0; store.set("puzzles", all); }
			});
		}
		return chain.then(function () { return n; });
	};

	// ================================================================ beyond a single match (2.0.0)
	// ------------------------------------------------------------ the records, counted
	// What the tables and heat maps of the records page show. Every number is counted from the list of records as
	// it is (the newest REC_MAX matches at most); nothing is estimated. A deck is told by the name it had in the
	// match, as everywhere on that page.
	const dayKey = function (t) { const d = new Date(Number(t) || 0); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
	core.dayKey = dayKey;
	core.stats = function (recs) {
		recs = (Array.isArray(recs) ? recs : core.records()).filter(function (r) { return !!r && typeof r === "object"; });
		const cell = function () { return { n: 0, w: 0 }; };
		const add = function (c, r) { c.n++; if (r.win) c.w++; };
		const out = { n: 0, w: 0, first: cell(), second: cell(), levels: LEVEL_LIST.map(cell), mine: [], theirs: [], days: Object.create(null), streak: { now: 0, best: 0 }, turns: { win: 0, lose: 0 } };
		const mine = new Map(), theirs = new Map();
		let tw = 0, tl = 0;
		for (const r of recs) {
			const lv = recLevel(r) - 1, mk = String(r.meName || ""), ak = String(r.aiName || "");
			add(out, r); add(r.first ? out.first : out.second, r); add(out.levels[lv], r);
			let m = mine.get(mk);
			if (!m) { m = { name: mk, id: Number(r.me) || 0, n: 0, w: 0, levels: LEVEL_LIST.map(cell), first: cell(), second: cell(), vs: Object.create(null), t: 0 }; mine.set(mk, m); }
			add(m, r); add(m.levels[lv], r); add(r.first ? m.first : m.second, r);
			if (!m.vs[ak]) m.vs[ak] = cell();
			add(m.vs[ak], r);
			if (Number(r.t) >= m.t) { m.t = Number(r.t) || 0; m.id = Number(r.me) || 0; }
			let a = theirs.get(ak);
			if (!a) { a = { name: ak, id: Number(r.ai) || 0, n: 0, w: 0 }; theirs.set(ak, a); }
			add(a, r);
			const dk = dayKey(r.t);
			if (!out.days[dk]) out.days[dk] = cell();
			add(out.days[dk], r);
			if (r.win) tw += Number(r.turns) || 0; else tl += Number(r.turns) || 0;
		}
		out.turns.win = out.w ? tw / out.w : 0;
		out.turns.lose = out.n - out.w ? tl / (out.n - out.w) : 0;
		const order = function (a, b) { return b.n - a.n || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); };
		out.mine = Array.from(mine.values()).sort(order);
		out.theirs = Array.from(theirs.values()).sort(order);
		// runs of wins, in the order the matches were played (the list is newest first; sorting keeps that order for equal times)
		let run = 0;
		for (const r of recs.slice().reverse().sort(function (a, b) { return (Number(a.t) || 0) - (Number(b.t) || 0); })) { run = r.win ? run + 1 : 0; if (run > out.streak.best) out.streak.best = run; }
		out.streak.now = run;
		return out;
	};
	// the last `weeks` weeks as a calendar: columns of seven days (Monday first), today in the last column
	core.calendar = function (st, weeks, now) {
		st = st && st.days ? st : core.stats(st);
		const end = new Date(now == null ? Date.now() : now);
		end.setHours(12, 0, 0, 0);
		const dow = (end.getDay() + 6) % 7, cols = [];
		for (let w = weeks - 1; w >= 0; w--) {
			const col = [];
			for (let d = 0; d < 7; d++) {
				const day = new Date(end.getTime());
				day.setDate(end.getDate() - dow - w * 7 + d);
				const key = dayKey(day.getTime()), c = st.days[key];
				col.push({ key: key, n: c ? c.n : 0, w: c ? c.w : 0, later: day.getTime() > end.getTime() });
			}
			cols.push(col);
		}
		return cols;
	};

	// ------------------------------------------------------------ the hand a match begins with, worked out
	// Exact numbers; no games are played for them. The seven cards are any seven of the deck, and a hand without a
	// Basic Pokémon is shuffled back and drawn again - so every number about the hand a match begins with is one
	// "given that it holds a Basic Pokémon". The six Prize cards are then any six of the other cards, and the cards
	// drawn next are any of the other cards, too. Cards that do the same are counted together: Trainer and Energy
	// cards by their name, Pokémon by the card itself (two Pokémon of one name can be different cards).
	const choose = function (n, k) { if (k < 0 || n < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
	const HAND = 7, PRIZES = 6;
	core.openingOdds = function (deck) {
		const d = deck && typeof deck === "object" ? deck : core.deckJson(deck);
		if (!d || !Array.isArray(d.cards)) return null;
		const by = new Map();
		let N = 0, B = 0, E = 0;
		for (const e of d.cards) {
			const n = Math.max(0, Math.floor(Number(e.count)) || 0);
			if (!n) continue;
			const uid = core.uidOf(e), c = core.zhCard(uid) || {}, type = String(c.card_type || e.card_type || "");
			const basic = type === "Pokemon" && c.stage === "Basic", energy = type.indexOf("Energy") >= 0;
			const key = type === "Pokemon" || !c.name ? "u:" + uid : "n:" + type + ":" + c.name;
			const row = by.get(key) || { uid: uid, n: 0, basic: basic, energy: energy, type: type };
			row.n += n;
			by.set(key, row);
			N += n; if (basic) B += n; if (energy) E += n;
		}
		const out = { ok: false, total: N, basics: B, energy: E, cards: Array.from(by.values()) };
		if (N < HAND + PRIZES + 2 || !B) return out;
		const all = choose(N, HAND), R = N - HAND;
		const valid = 1 - choose(N - B, HAND) / all;
		// the chance that exactly i of a group's n cards are in the hand and the hand holds a Basic Pokémon
		// (inBasics: the group is one of Basic Pokémon itself)
		const inHand = function (n, i, inBasics) {
			if (inBasics) return i ? choose(n, i) * choose(N - n, HAND - i) / all : (choose(N - n, HAND) - choose(N - B, HAND)) / all;
			return choose(n, i) * (choose(N - n, HAND - i) - choose(N - n - B, HAND - i)) / all;
		};
		const group = function (n, inBasics) {
			const g = { open: 0, open2: 0, turn2: 0, prized: 0, allPrized: 0 };
			for (let i = 0; i <= Math.min(n, HAND); i++) {
				const p = inHand(n, i, inBasics) / valid, left = n - i;
				if (i >= 1) g.open += p;
				if (i >= 2) g.open2 += p;
				g.turn2 += p * (i >= 1 ? 1 : 1 - choose(R - left, 2) / choose(R, 2));                 // (two more cards are drawn by the second turn)
				g.prized += p * (1 - choose(R - left, PRIZES) / choose(R, PRIZES));
				if (!i && n <= PRIZES) g.allPrized += p * choose(R - n, PRIZES - n) / choose(R, PRIZES);
			}
			return g;
		};
		out.ok = true;
		out.mulligan = 1 - valid;                                      // the first seven cards hold no Basic Pokémon
		out.mulligans = (1 - valid) / valid;                           // how often the hand is drawn again, on average
		out.oneBasic = B * choose(N - B, HAND - 1) / all / valid;      // exactly one Basic Pokémon to begin with
		const en = group(E, false);
		out.energyOpen = E ? en.open : 0;                              // at least one Energy card in the hand
		out.energyTurn2 = E ? en.turn2 : 0;                            // ... or among the two cards drawn next
		for (const row of out.cards) Object.assign(row, group(row.n, row.basic));
		const rank = { Pokemon: 0, Supporter: 1, Item: 2, Tool: 3, Stadium: 4, "Special Energy": 5, "Basic Energy": 6 };
		out.cards.sort(function (a, b) { return (rank[a.type] == null ? 9 : rank[a.type]) - (rank[b.type] == null ? 9 : rank[b.type]) || b.n - a.n || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0); });
		return out;
	};

	// ------------------------------------------------------------ the versions of a deck of one's own
	// A deck of the player's own changes over time. Whenever a match played with it goes into the records, the list
	// of cards it was played with is noted - another list than the one noted last is a new version - and the match
	// is counted on that version: "deckhist": { deckId: [{ h, t, c: [[uid, count] ...], n, w }] }, newest first,
	// VER_KEEP at most for a deck. (The decks that come with the tool never change: they have no versions.)
	const VER_KEEP = 12;
	core.VER_KEEP = VER_KEEP;
	const listOf = function (d) {
		const by = Object.create(null);
		for (const e of (d && d.cards) || []) { const n = Math.max(0, Math.floor(Number(e.count)) || 0); if (n) { const u = core.uidOf(e); by[u] = (by[u] || 0) + n; } }
		return Object.keys(by).sort().map(function (u) { return [u, by[u]]; });
	};
	const listKey = function (list) { return textKey(JSON.stringify(list)); };
	function cleanHist(obj) {
		const out = Object.create(null);
		if (!obj || typeof obj !== "object") return out;
		for (const k of Object.keys(obj)) {
			if (!/^\d{1,12}$/.test(k) || !Array.isArray(obj[k])) continue;
			const list = [];
			for (const v of obj[k].slice(0, VER_KEEP)) {
				if (!v || typeof v !== "object" || !Array.isArray(v.c) || !v.c.length || v.c.length > 60) continue;
				const c = v.c.filter(function (e) { return Array.isArray(e) && typeof e[0] === "string" && e[0].length > 0 && e[0].length <= 40 && Number.isInteger(e[1]) && e[1] > 0 && e[1] <= 60; }).map(function (e) { return [e[0], e[1]]; });
				if (c.length !== v.c.length) continue;
				const n = Math.max(0, Math.min(99999, Math.floor(Number(v.n)) || 0));
				list.push({ h: listKey(c), t: Number(v.t) || 0, c: c, n: n, w: Math.max(0, Math.min(n, Math.floor(Number(v.w)) || 0)) });
			}
			if (list.length) out[k] = list;
		}
		return out;
	}
	core.deckHist = function () { return cleanHist(store.get("deckhist", null)); };
	// a match with a deck of the player's own goes into the records: count it on the version it was played with
	function noteVersion(deckId, win, t) {
		const k = String(Number(deckId)), d = userDecks[k];
		if (!d) return "";
		const c = listOf(d), h = listKey(c), all = core.deckHist(), list = all[k] || [];
		if (!c.length) return "";
		if (!list.length || list[0].h !== h) { list.unshift({ h: h, t: Number(t) || Date.now(), c: c, n: 0, w: 0 }); if (list.length > VER_KEEP) list.length = VER_KEEP; }
		list[0].n++;
		if (win) list[0].w++;
		all[k] = list;
		store.set("deckhist", all);
		return h;
	}
	core.deckList = function (id) { const d = core.deckJson(id); return d ? listOf(d) : []; };
	// { now: the list as it is today, list: the versions (newest first; current: it is today's list), edited: today's list was not played yet }
	core.deckVersions = function (id) {
		const k = String(Number(id)), d = userDecks[k], list = core.deckHist()[k] || [], cards = d ? listOf(d) : [], now = d ? listKey(cards) : "";
		return { now: now, cards: cards, edited: !!d && (!list.length || list[0].h !== now), list: list.map(function (v, i) { return { h: v.h, t: v.t, cards: v.c, n: v.n, w: v.w, current: !i && v.h === now }; }) };
	};
	// from one list of cards to another ([[uid, count] ...]): what came in, what went out, how many cards stayed
	core.deckDiff = function (a, b) {
		const A = Object.create(null), B = Object.create(null), plus = [], minus = [];
		let same = 0;
		for (const e of a || []) A[e[0]] = (A[e[0]] || 0) + e[1];
		for (const e of b || []) B[e[0]] = (B[e[0]] || 0) + e[1];
		for (const u of Object.keys(B)) { const n = B[u] - (A[u] || 0); if (n > 0) plus.push([u, n]); same += Math.min(B[u], A[u] || 0); }
		for (const u of Object.keys(A)) { const n = A[u] - (B[u] || 0); if (n > 0) minus.push([u, n]); }
		const ord = function (x, y) { return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0; };
		return { plus: plus.sort(ord), minus: minus.sort(ord), same: same };
	};
	// the deck gets the list of one of its versions again -> { gone: how many of its cards are no longer cards of the tool }
	core.restoreVersion = function (id, h) {
		const k = String(Number(id)), d = userDecks[k], v = (core.deckHist()[k] || []).find(function (x) { return x.h === h; });
		if (!d || !v) return null;
		const next = JSON.parse(JSON.stringify(d)), old = Object.create(null), cards = [];
		let gone = 0;
		for (const e of d.cards || []) old[core.uidOf(e)] = e;
		for (const e of v.c) { if (old[e[0]]) cards.push(Object.assign({}, old[e[0]], { count: e[1] })); else if (data.cards[e[0]]) cards.push(entryOf(e[0], e[1])); else gone += e[1]; }
		next.cards = cards;
		core.saveUserDeck(next);
		return { gone: gone };
	};

	// ------------------------------------------------------------ how strong a deck is (for matches nobody plays)
	// meta.ratings: { deckId: number } - worked out once, from matches the computer played against itself with every
	// deck that comes with the tool (tools/build/build_ratings.js). A deck without a number counts as average.
	const RATE_MID = 1500;
	core.rating = function (id) { const r = data.meta && data.meta.ratings ? Number(data.meta.ratings[String(Number(id))]) : NaN; return Number.isFinite(r) ? r : RATE_MID; };
	core.rated = function (id) { return !!(data.meta && data.meta.ratings && Number.isFinite(Number(data.meta.ratings[String(Number(id))]))); };
	core.winChance = function (a, b) { return 1 / (1 + Math.pow(10, (core.rating(b) - core.rating(a)) / 400)); };
	const shuffled = function (list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
	const fromShelf = function () { return core.listDecks().filter(function (d) { return d.kind !== "user" && d.total === 60; }); };

	// ------------------------------------------------------------ the gym challenge
	// Thirteen opponents in a row: eight gyms, each with a deck of one type, then four stronger players and a champion.
	// A gym is open once the gyms before it are beaten; beating it gives its badge, for good. The last five are one
	// run: they are played one after the other with the same deck, and a loss ends the run (it begins again at the
	// first of the five). Every match of the challenge is an ordinary match otherwise: it goes into the records and
	// lights the deck's colour. "gym": { badges: { stage: { t, deck, name } }, tries: { stage: n },
	// run: { deck, won: [stages] } | null, hall: [{ t, deck, name }] (the runs that beat the champion) }
	const GYM = [["g1", "G", 1], ["g2", "R", 1], ["g3", "W", 2], ["g4", "L", 2], ["g5", "P", 3], ["g6", "F", 3], ["g7", "D", 4], ["g8", "M", 4], ["e1", "N", 4], ["e2", "C", 4], ["e3", "", 5], ["e4", "", 5], ["ch", "", 5]];
	const GYM_IDS = GYM.map(function (g) { return g[0]; }), ELITE = ["e1", "e2", "e3", "e4", "ch"], HALL_KEEP = 20;
	let gymDecks = null;
	core.gymStages = function () {
		if (!gymDecks) {
			const pool = fromShelf(), used = new Set(), out = Object.create(null);
			const ofType = function (id, type) { let n = 0; for (const e of core.deckEntries(id)) { const c = core.zhCard(e.uid); if (c && c.card_type === "Pokemon" && c.energy_type === type) n += e.count; } return n; };
			const best = function (score) { let pick = null, top = -Infinity; for (const d of pool) { if (used.has(d.id)) continue; const s = score(d); if (s > top) { top = s; pick = d; } } if (pick) used.add(pick.id); return pick ? pick.id : 0; };
			// a deck of the type: the one with the most Pokémon of it (of several, the strongest); nobody has the deck of another
			for (const g of GYM) if (g[1]) out[g[0]] = best(function (d) { return ofType(d.id, g[1]) * 100000 + core.rating(d.id); });
			// the last three: the strongest decks that are left - the strongest of all is the champion's
			for (const id of ["ch", "e4", "e3"]) out[id] = best(function (d) { return core.rating(d.id); });
			gymDecks = out;
		}
		return GYM.map(function (g, i) { return { id: g[0], n: i, kind: g[0] === "ch" ? "champion" : (g[0].charAt(0) === "e" ? "elite" : "gym"), type: g[1], level: g[2], deck: gymDecks[g[0]] }; });
	};
	function cleanGym(g) {
		const out = { badges: Object.create(null), tries: Object.create(null), run: null, hall: [] };
		if (!g || typeof g !== "object") return out;
		const ref = function (x) { return { t: Number(x.t) || 0, deck: Math.max(0, Math.floor(Number(x.deck)) || 0), name: String(x.name || "").slice(0, 60) }; };
		for (const id of GYM_IDS) {
			const b = g.badges && g.badges[id], n = g.tries ? Math.floor(Number(g.tries[id])) : 0;
			if (b && typeof b === "object" && ELITE.indexOf(id) < 0) out.badges[id] = ref(b);
			if (n > 0) out.tries[id] = Math.min(n, 99999);
		}
		if (g.run && typeof g.run === "object" && Array.isArray(g.run.won)) {
			let k = 0;
			while (k < 4 && g.run.won[k] === ELITE[k]) k++;
			if (k) out.run = { deck: Math.max(0, Math.floor(Number(g.run.deck)) || 0), won: ELITE.slice(0, k) };
		}
		if (Array.isArray(g.hall)) out.hall = g.hall.filter(function (x) { return !!x && typeof x === "object"; }).slice(0, HALL_KEEP).map(ref);
		return out;
	}
	core.gym = function () { return cleanGym(store.get("gym", null)); };
	core.gymBadges = function () { const g = core.gym(); return GYM_IDS.filter(function (id) { return !!g.badges[id]; }).length; };
	// can this opponent be played now, with this deck? (the last five: only the next of the run, with the run's deck)
	core.gymOpen = function (stage, deck) {
		const i = GYM_IDS.indexOf(stage), g = core.gym(), k = ELITE.indexOf(stage);
		if (i < 0) return false;
		if (k < 0) return !!g.badges[stage] || GYM_IDS.slice(0, i).every(function (id) { return !!g.badges[id]; });
		if (core.gymBadges() < 8) return false;
		if (!k) return true;
		return !!g.run && g.run.deck === Number(deck) && g.run.won.length === k;
	};
	// the opponent of the last five that is next for this deck (the first, unless a run with this deck is under way)
	core.gymNext = function (deck) { const g = core.gym(); return g.run && g.run.deck === Number(deck) ? ELITE[g.run.won.length] : "e1"; };
	core.gymResult = function (stage, win, deck, name, t) {
		if (!core.gymOpen(stage, deck)) return null;
		const g = core.gym(), k = ELITE.indexOf(stage), out = { kind: "gym", stage: stage, win: !!win, badge: false, hall: false, badges: 0 };
		const ref = { t: Number(t) || Date.now(), deck: Number(deck) || 0, name: String(name || "").slice(0, 60) };
		g.tries[stage] = (g.tries[stage] || 0) + 1;
		if (k < 0) { if (win && !g.badges[stage]) { g.badges[stage] = ref; out.badge = true; } }
		else if (!win) g.run = null;
		else if (stage === "ch") { g.hall.unshift(ref); if (g.hall.length > HALL_KEEP) g.hall.length = HALL_KEEP; g.run = null; out.hall = true; }
		else { if (!k) g.run = { deck: ref.deck, won: [] }; g.run.won.push(stage); }
		store.set("gym", g);
		out.badges = GYM_IDS.filter(function (id) { return !!g.badges[id]; }).length;
		return out;
	};
	core.gymReset = function () { store.remove("gym"); };

	// ------------------------------------------------------------ a tournament
	// Eight or sixteen players, Swiss: three or four rounds, everybody plays every round, players with the same
	// number of wins meet, nobody meets the same opponent twice. The player's own matches are played at the table;
	// the other tables are decided by the strength of the two decks (core.winChance) and a number drawn for the
	// table. Ranking: wins, then how well one's opponents did (their share of wins, a quarter at least), then how
	// well theirs did. "cup": { cur: { id, t, size, level, seed, deck, name, decks: [mine, the others'],
	// names: [which name each of the others has], rounds: [[[a, b, winner] ...] ...], pairs: [[a, b] ...] | null },
	// past: [{ t, size, level, deck, name, rank, w, l }] } - player 0 is the one at this device.
	const CUP_ROUNDS = { 8: 3, 16: 4 }, CUP_PAST = 20, CUP_NAMES = 24;
	core.CUP_NAMES = CUP_NAMES;
	const pairsOk = function (list, size, withWinner) {
		if (!Array.isArray(list) || list.length !== size / 2) return false;
		const seen = new Set();
		for (const p of list) {
			if (!Array.isArray(p) || p.length !== (withWinner ? 3 : 2) || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) || p[0] < 0 || p[1] < 0 || p[0] >= size || p[1] >= size || p[0] === p[1] || seen.has(p[0]) || seen.has(p[1])) return false;
			if (withWinner && p[2] !== p[0] && p[2] !== p[1]) return false;
			seen.add(p[0]); seen.add(p[1]);
		}
		return true;
	};
	function cleanCup(c) {
		if (!c || typeof c !== "object" || !CUP_ROUNDS[c.size] || LEVEL_LIST.indexOf(c.level) < 0 || !Number.isInteger(c.seed) || typeof c.id !== "string" || !/^[a-z0-9]{1,20}$/.test(c.id)) return null;
		const size = c.size, total = CUP_ROUNDS[size];
		if (!Array.isArray(c.decks) || c.decks.length !== size || !c.decks.every(function (d) { return Number.isInteger(d) && d > 0; })) return null;
		if (!Array.isArray(c.names) || c.names.length !== size - 1 || !c.names.every(function (n) { return Number.isInteger(n) && n >= 0 && n < CUP_NAMES; })) return null;
		if (!Array.isArray(c.rounds) || c.rounds.length > total || !c.rounds.every(function (r) { return pairsOk(r, size, true); })) return null;
		const done = c.rounds.length >= total;
		if (!done && !pairsOk(c.pairs, size, false)) return null;
		return { id: c.id, t: Number(c.t) || 0, size: size, level: c.level, seed: c.seed >>> 0, deck: c.decks[0], name: String(c.name || "").slice(0, 60), decks: c.decks.slice(), names: c.names.slice(),
			rounds: c.rounds.map(function (r) { return r.map(function (p) { return p.slice(); }); }), pairs: done ? null : c.pairs.map(function (p) { return p.slice(); }) };
	}
	function cleanPast(l) {
		if (!Array.isArray(l)) return [];
		return l.filter(function (x) { return !!x && typeof x === "object" && CUP_ROUNDS[x.size]; }).slice(0, CUP_PAST).map(function (x) {
			const w = Math.max(0, Math.min(9, Math.floor(Number(x.w)) || 0)), l2 = Math.max(0, Math.min(9, Math.floor(Number(x.l)) || 0));
			return { t: Number(x.t) || 0, size: x.size, level: core.levelOf(x.level), deck: Math.max(0, Math.floor(Number(x.deck)) || 0), name: String(x.name || "").slice(0, 60), rank: Math.max(1, Math.min(x.size, Math.floor(Number(x.rank)) || x.size)), w: w, l: l2 };
		});
	}
	core.cup = function () { const s = store.get("cup", null); return { cur: cleanCup(s && s.cur), past: cleanPast(s && s.past) }; };
	core.cupRounds = function (size) { return CUP_ROUNDS[size] || 0; };
	const cupRng = function (cur, round, what) { return mulberry((cur.seed ^ Math.imul(round + 1, 0x9e3779b1) ^ Math.imul(what + 1, 0x85ebca6b)) >>> 0); };
	// the table: [{ i, w, l, omw, oomw, rank }], the first in rank first
	core.cupStandings = function (cur) {
		const rows = [];
		for (let i = 0; i < cur.size; i++) rows.push({ i: i, w: 0, l: 0, opp: [], omw: 0, oomw: 0, rank: 0 });
		for (const rd of cur.rounds) for (const p of rd) { const a = rows[p[0]], b = rows[p[1]]; a.opp.push(p[1]); b.opp.push(p[0]); if (p[2] === p[0]) { a.w++; b.l++; } else { b.w++; a.l++; } }
		const share = function (r) { return r.w + r.l ? Math.max(0.25, r.w / (r.w + r.l)) : 0.25; };
		for (const r of rows) r.omw = r.opp.length ? r.opp.reduce(function (s, o) { return s + share(rows[o]); }, 0) / r.opp.length : 0;
		for (const r of rows) r.oomw = r.opp.length ? r.opp.reduce(function (s, o) { return s + rows[o].omw; }, 0) / r.opp.length : 0;
		const lot = shuffled(rows.map(function (r) { return r.i; }), cupRng(cur, 0, 1));            // what is still equal after all that: by lot, the same lot every time
		const sorted = rows.slice().sort(function (a, b) { return b.w - a.w || b.omw - a.omw || b.oomw - a.oomw || lot.indexOf(a.i) - lot.indexOf(b.i); });
		sorted.forEach(function (r, k) { r.rank = k + 1; });
		return sorted;
	};
	// who plays whom in the round that comes next
	function cupPair(cur) {
		const n = cur.size, round = cur.rounds.length + 1, rng = cupRng(cur, round, 2);
		const met = [], wins = [];
		for (let i = 0; i < n; i++) { met.push(new Set()); wins.push(0); }
		for (const rd of cur.rounds) for (const p of rd) { met[p[0]].add(p[1]); met[p[1]].add(p[0]); wins[p[2]]++; }
		const order = shuffled(wins.map(function (w, i) { return i; }), rng).sort(function (a, b) { return wins[b] - wins[a]; });     // (the sort keeps the drawn order among equals)
		const go = function (list) {
			if (!list.length) return [];
			const a = list[0];
			for (let j = 1; j < list.length; j++) {
				if (met[a].has(list[j])) continue;
				const rest = go(list.slice(1, j).concat(list.slice(j + 1)));
				if (rest) return [[a, list[j]]].concat(rest);
			}
			return null;
		};
		let pairs = go(order);
		if (!pairs) { pairs = []; for (let i = 0; i < n; i += 2) pairs.push([order[i], order[i + 1]]); }       // (cannot happen with these sizes and rounds)
		return pairs;
	}
	core.cupNew = function (o) {
		o = o || {};
		const size = CUP_ROUNDS[o.size] ? Number(o.size) : 8, me = Number(o.deck), t = Number(o.t) || Date.now();
		const seed = Number.isInteger(o.seed) ? o.seed >>> 0 : Math.floor(Math.random() * 4294967296) >>> 0;
		const others = fromShelf().map(function (d) { return d.id; }).filter(function (id) { return id !== me; });
		if (!core.deckJson(me) || others.length < size - 1) return null;
		const cur = { id: "c" + Math.floor(t).toString(36) + (seed % 1296).toString(36), t: t, size: size, level: core.levelOf(o.level), seed: seed, deck: me, name: String(o.name || "").slice(0, 60), decks: [], names: [], rounds: [], pairs: null };
		const rng = cupRng(cur, 0, 0);
		cur.decks = [me].concat(shuffled(others, rng).slice(0, size - 1));
		const names = [];
		for (let i = 0; i < CUP_NAMES; i++) names.push(i);
		cur.names = shuffled(names, rng).slice(0, size - 1);
		cur.pairs = cupPair(cur);
		store.set("cup", { cur: cur, past: core.cup().past });
		return cleanCup(cur);
	};
	// the player's own table in the round that is being played: { round, opp: which player, deck: the opponent's }
	core.cupTable = function (cur) {
		cur = cur || core.cup().cur;
		const p = cur && cur.pairs ? cur.pairs.find(function (x) { return x[0] === 0 || x[1] === 0; }) : null;
		return p ? { round: cur.rounds.length + 1, opp: p[0] === 0 ? p[1] : p[0], deck: cur.decks[p[0] === 0 ? p[1] : p[0]] } : null;
	};
	// the player's match of the round is over: the other tables are decided, the next round is drawn (or it is all over)
	core.cupResult = function (mode, win, t) {
		const all = core.cup(), cur = all.cur;
		if (!cur || !cur.pairs || !mode || mode.kind !== "cup" || mode.id !== cur.id || mode.round !== cur.rounds.length + 1) return null;
		const rng = cupRng(cur, mode.round, 3);
		cur.rounds.push(cur.pairs.map(function (p) {
			const a = p[0], b = p[1], draw = rng();                    // (a number is drawn for every table, the player's too: the others do not depend on where that one is)
			if (a === 0 || b === 0) return [a, b, win ? 0 : (a === 0 ? b : a)];
			return [a, b, draw < core.winChance(cur.decks[a], cur.decks[b]) ? a : b];
		}));
		const out = { kind: "cup", round: mode.round, win: !!win, done: cur.rounds.length >= CUP_ROUNDS[cur.size], rank: 0, w: 0, l: 0 };
		const mine = core.cupStandings(cur).find(function (r) { return r.i === 0; });
		out.rank = mine.rank; out.w = mine.w; out.l = mine.l;
		if (out.done) {
			cur.pairs = null;
			all.past.unshift({ t: Number(t) || Date.now(), size: cur.size, level: cur.level, deck: cur.deck, name: cur.name, rank: mine.rank, w: mine.w, l: mine.l });
			if (all.past.length > CUP_PAST) all.past.length = CUP_PAST;
		} else cur.pairs = cupPair(cur);
		store.set("cup", { cur: cur, past: all.past });
		return out;
	};
	// the tournament is given up (or, when it is over, put away); the list of finished ones stays
	core.cupDrop = function () { const all = core.cup(); if (all.past.length) store.set("cup", { cur: null, past: all.past }); else store.remove("cup"); };

	// ------------------------------------------------------------ a match that belongs to one of the two
	// m.opts.mode: { kind: "gym", stage } or { kind: "cup", id, round }. It is saved with a match in progress, and
	// when the match goes into the records its result is passed on (battle.js).
	function cleanMode(x) {
		if (!x || typeof x !== "object") return null;
		if (x.kind === "gym" && GYM_IDS.indexOf(x.stage) >= 0) return { kind: "gym", stage: x.stage };
		if (x.kind === "cup" && typeof x.id === "string" && /^[a-z0-9]{1,20}$/.test(x.id) && Number.isInteger(x.round) && x.round >= 1 && x.round <= 9) return { kind: "cup", id: x.id, round: x.round };
		return null;
	}
	core.cleanMode = cleanMode;
	// is the match still what it says it is? (the gym open for this deck; this round of this tournament not played yet)
	core.modeOpen = function (mode, deck) {
		mode = cleanMode(mode);
		if (!mode) return false;
		if (mode.kind === "gym") return core.gymOpen(mode.stage, deck);
		const cur = core.cup().cur;
		return !!cur && !!cur.pairs && cur.id === mode.id && cur.rounds.length + 1 === mode.round && cur.deck === Number(deck);
	};
	core.modeResult = function (mode, win, deck, name, t) {
		mode = cleanMode(mode);
		if (!mode || !core.modeOpen(mode, deck)) return null;
		return mode.kind === "gym" ? core.gymResult(mode.stage, win, deck, name, t) : core.cupResult(mode, win, t);
	};
	// the three stores above as they are (taken before a result is written, put back when the result is taken back)
	const SIDE = ["deckhist", "gym", "cup"];
	const sideMark = function () { const o = {}; for (const k of SIDE) o[k] = store.get(k, null); return JSON.parse(JSON.stringify(o)); };
	const sideBack = function (o) { if (!o) return; for (const k of SIDE) { if (o[k] == null) store.remove(k); else store.set(k, o[k]); } };
	core.sideMark = sideMark;
	core.sideBack = sideBack;
	// a backup brings them along: what is there stays, what is missing is added
	core.sideImport = function (obj, replace) {
		if (replace) for (const k of SIDE) store.remove(k);
		const have = core.deckHist(), inc = cleanHist(obj && obj.deckhist);
		for (const k of Object.keys(inc)) {
			if (!userDecks[k]) continue;
			const seen = new Set((have[k] || []).map(function (v) { return v.h + ":" + v.t; }));
			have[k] = (have[k] || []).concat(inc[k].filter(function (v) { return !seen.has(v.h + ":" + v.t); })).sort(function (a, b) { return b.t - a.t; }).slice(0, VER_KEEP);
		}
		if (Object.keys(have).length) store.set("deckhist", have);
		if (obj && obj.gym && typeof obj.gym === "object") {
			const g = core.gym(), gi = cleanGym(obj.gym);
			for (const id of Object.keys(gi.badges)) if (!g.badges[id]) g.badges[id] = gi.badges[id];
			for (const id of Object.keys(gi.tries)) g.tries[id] = Math.max(g.tries[id] || 0, gi.tries[id]);
			if (!g.run && gi.run) g.run = gi.run;
			const seen = new Set(g.hall.map(function (x) { return x.t; }));
			g.hall = g.hall.concat(gi.hall.filter(function (x) { return !seen.has(x.t); })).sort(function (a, b) { return b.t - a.t; }).slice(0, HALL_KEEP);
			store.set("gym", g);
		}
		if (obj && obj.cup && typeof obj.cup === "object") {
			const c = core.cup(), cur = cleanCup(obj.cup.cur), past = cleanPast(obj.cup.past);
			const seen = new Set(c.past.map(function (x) { return x.t; }));
			const all = c.past.concat(past.filter(function (x) { return !seen.has(x.t); })).sort(function (a, b) { return b.t - a.t; }).slice(0, CUP_PAST);
			const keep = c.cur || (cur && core.deckJson(cur.deck) && cur.decks.every(function (d) { return !!core.deckJson(d); }) ? cur : null);
			if (keep || all.length) store.set("cup", { cur: keep, past: all });
		}
	};
	return core;
}

// ====================================================================== match controller
function makeMatchClass(core) {
	const GD = core.GD;
	const C = GD.C;
	const HUMAN = 0, AI = 1;
	// Keys the interface uses for slots. Deliberately not the engine's instance ids: asking for those allocates
	// them, and the order of allocation must not depend on what the interface happens to look at.
	const uiKeys = new WeakMap();
	let nextUiKey = 1;
	function uiKey(o) { let k = uiKeys.get(o); if (k === undefined) { k = nextUiKey++; uiKeys.set(o, k); } return k; }
	const textSum = function (k) { let h = 0; for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0; return h; };

	// A bridge that lets the human answer the bench-size clean-up themselves (the stock one always auto-picks).
	let HumanBridge = null;
	function bridgeClass() {
		if (HumanBridge) return HumanBridge;
		HumanBridge = class HumanBridge extends C.HeadlessMatchBridge {
			_resolve_bench_limit_cleanup(d) {
				const base = GD.int(d.$get("player", -1));
				const ctx = GD.dict();
				const mine = [];
				for (const st of GD.iter(d.$get("steps", []))) {
					if (!GD.isDict(st)) continue;
					const id = String(st.$get("id", ""));
					if (id === "") continue;
					const owner = GD.int(st.$get("chooser_player_index", base));
					if (owner === HUMAN) { mine.push(st); continue; }
					// the other side's part is decided the same way the stock bridge does it
					const items = Array.from(st.$get("items", []) || []);
					const required = GD.int(st.$get("min_select", 1));
					const selected = Array.from(this._pick_bench_cleanup_items_with_strategy(st, items, owner, required) || []);
					for (let i = Math.max(items.length - required, 0); i < items.length && selected.length < required; i++) if (selected.indexOf(items[i]) < 0) selected.push(items[i]);
					ctx.$set(id, selected);
				}
				if (!mine.length) { super._resolve_bench_limit_cleanup(d); return; }
				this.$cleanup = { ctx, steps: mine, player: base };
				this._pending_choice = "bench_limit_cleanup";
				this._dialog_data = d.$duplicate(false);
			}
		};
		return HumanBridge;
	}

	class Match {
		constructor(opts) {
			this.opts = Object.assign({ playerDeck: 0, aiDeck: 0, seed: null, first: "coin", level: 3, legacy: false, tutorial: false }, opts);
			this.seed = this.opts.seed == null ? (Math.floor(Math.random() * 2147483000) + 1) : this.opts.seed;
			this.log = [];
			this.listeners = [];
			this.over = null;
			this.error = null;
			this.lastCoin = null;
			this.started = false;
			this.aiSteps = 0;
			this.journal = [];          // every accepted human input, in a form that can be replayed after a reload
			// Where each step of the player begins in the journal, and what it was (for "undo the last step"). A step is
			// one thing the player decided: an action together with the choices it brought along, or a choice that
			// came by itself (at the start of the game, or during the opponent's turn).
			this.steps = [];
			this.chain = false;         // the inputs that follow belong to the action before them
			this.gaveUp = false;
			this.replaying = false;
			// (another language: the cards of the two decks say what an attack with two names is called)
			// (opts.decks: the two decks themselves instead of their numbers - a recording is played with the decks as they were)
			const uids = (i, id) => (this.opts.decks && this.opts.decks[i] ? (this.opts.decks[i].cards || []).map(function (e) { return core.uidOf(e); }) : core.deckEntries(id).map(function (e) { return e.uid; }));
			if (core.cardLang !== "zh") core.nameScope(uids(0, this.opts.playerDeck).concat(uids(1, this.opts.aiDeck)));
		}
		on(fn) { this.listeners.push(fn); }
		emit(ev) { for (const f of this.listeners) { try { f(ev); } catch (e) { /* listener errors never break the game */ } } }

		start() {
			const db = core.db;
			const deckOf = (i, id) => (this.opts.decks && this.opts.decks[i] ? C.DeckData.from_dict(GD.fromJS(this.opts.decks[i])) : db.get_deck(Number(id)));
			const d0 = deckOf(0, this.opts.playerDeck), d1 = deckOf(1, this.opts.aiDeck);
			if (!d0 || !d1) throw new Error(T("找不到卡组"));
			this.decks = [d0, d1];
			this.deckNames = [d0.deck_name, d1.deck_name];
			// every source of randomness is derived from the match seed, so "replay this deal" really repeats it
			let ent = (this.seed >>> 0) || 1;
			GD.config.entropy = function () { ent = (Math.imul(ent ^ (ent >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ent; };
			GD.config.entropyGet = function () { return ent; };                 // (the fifth level puts it back after every look: sealed())
			GD.config.entropySet = function (v) { ent = v >>> 0; };
			GD.seed(this.seed);
			const gsm = new C.GameStateMachine();
			this.gsm = gsm;
			const rng = gsm.coin_flipper._rng;
			if (rng) rng.seed = this.seed;
			gsm.coin_flipper.coin_flipped.connect((res) => this.onCoin(!!res));
			GD.seed(this.seed);
			const ps = new C.PlayerState();
			ps.set_forced_shuffle_seed(this.seed);
			const Bridge = bridgeClass();
			this.bridge = new Bridge();
			this.bridge.$bind(gsm);
			// legacy: a match begun in version 1.0.0 — its opponent, unchanged; it counts as purple
			this.level = this.opts.legacy ? 3 : core.levelOf(this.opts.level);
			const made = this.opts.legacy ? core.makeAI(AI, d1, 0, this.seed, "v1") : core.makeAI(AI, d1, this.level, this.seed);
			this.ai = made.ai;
			this.pilot = made.pilot;
			if (this.ai.$deep) {
				// the fifth level: where in the match a look is made, what the table is at that moment, and what an
				// earlier run of this match came to (opts.looks: a saved match, a step taken back)
				const d = this.ai.$deep;
				d.at = () => this.journal.length;
				d.lines = () => this.logSum | 0;
				d.token = () => this.journal.length + ":" + (this.logCount || 0);
				d.known = Array.isArray(this.opts.looks) && this.opts.looks.length ? this.opts.looks.slice() : null;
			}
			this.bridge.set_ai_controllers(null, this.ai);
			gsm.action_logged.connect((a) => this.onAction(a));
			gsm.game_over.connect((w, reason) => { this.over = { winner: w, reason: String(reason || "") }; });
			const force = this.opts.first === "me" ? HUMAN : (this.opts.first === "ai" ? AI : -1);
			gsm.start_game(d0, d1, force, this.opts.first === "coin");
			this.assignSkins();
			this.started = true;
			this.bridge.bootstrap_pending_setup();
			return this;
		}

		assignSkins() {
			this.skin = new Map();
			this.cardUid = new Map();                 // card instance id -> card uid, for the cards an action record names
			this.uidByName = [{}, {}];
			const st = this.gsm.game_state;
			const deckIds = [Number(this.opts.playerDeck), Number(this.opts.aiDeck)];
			for (let pi = 0; pi < 2; pi++) {
				const p = st.players[pi];
				const all = [].concat(p.deck, p.hand, p.prizes, p.discard_pile).sort((a, b) => a.instance_id - b.instance_id);
				const byUid = new Map();
				for (const inst of all) {
					const uid = inst.card_data ? inst.card_data.get_uid() : "";
					if (!byUid.has(uid)) byUid.set(uid, []);
					byUid.get(uid).push(inst);
				}
				for (const [uid, insts] of byUid) {
					const skins = core.skinsFor(deckIds[pi], uid, insts.length);
					insts.forEach((inst, i) => { this.skin.set(inst.instance_id, skins[i]); this.cardUid.set(inst.instance_id, uid); });
					const nm = insts[0].card_data ? String(insts[0].card_data.name) : "";
					if (nm && !this.uidByName[pi][nm]) this.uidByName[pi][nm] = uid;
				}
			}
		}

		onCoin(heads) {
			this.coinCount = (this.coinCount || 0) + 1;
			const st = this.gsm.game_state;
			const rec = { type: -1, kind: "coin", coin: heads, player: st ? st.current_player_index : -1, turn: st ? st.turn_number : 0, text: T("投币：{0}", heads ? T("\u6b63\u9762") : T("\u53cd\u9762")) };
			this.pushLog(rec);
		}
		onAction(a) {
			const rec = { type: a.action_type, kind: String(C.GameAction.ActionType.$find_key(a.action_type) || "").toLowerCase(), player: a.player_index, turn: a.turn_number, text: String(a.description || "") };
			// the name of the card that was just played in the open (never for draws or prizes, which stay hidden)
			if (["play_trainer", "play_stadium", "play_tool", "play_pokemon", "evolve", "attach_energy", "setup_place_active", "setup_place_bench"].indexOf(rec.kind) >= 0 && GD.isDict(a.data)) {
				const d = a.data;
				const nm = d.$get("card_name", null) || d.$get("energy", null) || d.$get("tool", null) || d.$get("evolution", null) || d.$get("to", null);
				if (typeof nm === "string" && nm) { rec.cardName = nm; const u = this.uidByName[rec.player] && this.uidByName[rec.player][nm]; if (u) rec.uid = u; }
			}
			if (GD.isDict(a.data)) this.describe(rec, a.data);
			this.pushLog(rec);
		}
		// What the animations need to know about an action, as plain values. Nothing here may tell more than a player
		// at the table would see: the cards of a draw or of a prize taken are named only when they are the human's
		// own, cards that are discarded or shown to both players are always named.
		describe(rec, d) {
			const get = (k) => d.$get(k, null);
			const str = (k) => { const v = get(k); return typeof v === "string" ? v : ""; };
			switch (rec.kind) {
				case "attack": rec.attack = str("attack_name"); break;
				case "use_ability":
					rec.ability = str("ability_name"); rec.pokemon = str("pokemon_name");
					// the engine also reports a few things under this heading that nobody "uses"; the one that can be seen on
					// the table is a tool that keeps its Pokémon from being Knocked Out
					if (!rec.ability && str("tool") && str("target")) { rec.note = "survive"; rec.pokemon = str("target"); rec.tool = str("tool") === "Knockout prevention" ? "" : str("tool"); rec.slotKey = this.slotKeyFor(rec.player, 0, rec.pokemon); }
					else rec.slotKey = this.slotKeyFor(rec.player, get("source_slot_runtime_id"), rec.pokemon);
					break;
				case "evolve": rec.cardId = GD.int(get("evolution_instance_id") || 0); rec.base = str("base"); break;
				case "damage_dealt": rec.target = str("target"); rec.damage = GD.int(get("damage") || 0); break;
				case "knockout": case "send_out": rec.pokemon = str("pokemon_name"); break;
				case "retreat": rec.from = str("from"); rec.to = str("to"); break;
				case "attach_energy": if (get("source") != null || get("count") != null) rec.byEffect = true; rec.target = str("target"); break;   // attached by an effect, not played from the hand
				case "play_tool": rec.target = str("target"); break;
				case "use_stadium": rec.cardName = str("card_name"); break;
				case "draw_card": case "take_prize": case "discard": case "public_reveal": case "mulligan": {
					const ids = Array.from(get("card_instance_ids") || []).map((x) => GD.int(x));
					rec.count = GD.int(get("count") || ids.length || 0);
					let from = str("source_zone"), to = str("destination_zone");
					const zc = Array.from(get("zone_changes") || []);
					if (zc.length && GD.isDict(zc[0])) { from = from || String(zc[0].$get("source_zone", "") || ""); to = to || String(zc[0].$get("destination_zone", "") || ""); }
					if (rec.kind === "draw_card") { from = from || "deck"; to = to || "hand"; }
					if (rec.kind === "take_prize") { from = "prizes"; to = to || "hand"; }
					rec.from = from; rec.to = to;
					if (!this.cardUid) this.assignSkins();           // the first cards are dealt before start() gets to it
					if (rec.player === HUMAN || rec.kind === "discard" || rec.kind === "public_reveal") {
						rec.cards = ids.map((id) => ({ id: id, uid: this.cardUid.get(id) || "", print: this.skin.get(id) || null })).filter((c) => c.uid);
					}
					break;
				}
			}
		}
		// the interface's key of the Pokémon an action names (0 when it cannot be told)
		slotKeyFor(player, runtimeId, name) {
			const p = this.gsm.game_state.players[player];
			if (!p) return 0;
			const slots = [p.active_pokemon].concat(Array.from(p.bench)).filter(Boolean);
			let hit = null;
			const rid = GD.int(runtimeId || 0);
			if (rid && GD.peek_instance_id) hit = slots.find((s) => GD.peek_instance_id(s) === rid) || null;
			if (!hit && name) hit = slots.find((s) => String(s.get_pokemon_name()) === name) || null;
			return hit ? uiKey(hit) : 0;
		}
		pushLog(rec) {
			rec.n = this.logCount = (this.logCount || 0) + 1;
			// one number for everything that has happened so far (what the engine wrote, not what a language makes of
			// it): the fifth level knows by it whether a look on record was made at this very moment of this very match
			this.logSum = (Math.imul(this.logSum | 0, 31) + textSum(rec.kind === "coin" ? "coin:" + (rec.coin ? 1 : 0) : rec.kind + ":" + rec.player + ":" + rec.text)) | 0;
			this.log.push(rec);
			if (this.log.length > 2000) this.log.splice(0, 500);
			this.emit({ type: "log", rec });
		}

		// ------------------------------------------------------------ state for rendering
		cardView(inst) {
			if (!inst) return null;
			const cd = inst.card_data;
			const uid = cd ? cd.get_uid() : "";
			return { id: inst.instance_id, uid, name: cd ? cd.name : "?", type: cd ? cd.card_type : "", owner: inst.owner_index, print: this.skin.get(inst.instance_id) || null, ref: inst };
		}
		slotView(slot, isActive, owner) {
			if (!slot || !slot.get_top_card()) return null;
			const ep = this.gsm.effect_processor, st = this.gsm.game_state;
			const top = slot.get_top_card();
			let maxHp = 0, remaining = 0, retreat = 0;
			try { maxHp = ep.get_effective_max_hp(slot, st); } catch (e) { maxHp = slot.get_max_hp(); }
			try { remaining = ep.get_effective_remaining_hp(slot, st); } catch (e) { remaining = slot.get_remaining_hp(); }
			try { retreat = ep.get_effective_retreat_cost(slot, st); } catch (e) { retreat = slot.get_retreat_cost(); }
			const status = [];
			const sc = slot.status_conditions;
			for (const k of sc.$keys()) if (GD.t(sc.$get(k))) status.push(String(k));
			return {
				key: uiKey(slot), ref: slot, owner, isActive,
				top: this.cardView(top),
				stack: slot.pokemon_stack.map((c) => this.cardView(c)),
				energies: slot.attached_energy.map((c) => this.cardView(c)),
				tools: slot.get_attached_tools().map((c) => this.cardView(c)),
				damage: slot.damage_counters, maxHp, hp: Math.max(0, remaining), retreat, status,
				playedTurn: slot.turn_played, evolvedTurn: slot.turn_evolved,
			};
		}
		snapshot() {
			const st = this.gsm.game_state;
			const players = [];
			for (let pi = 0; pi < 2; pi++) {
				const p = st.players[pi];
				const layout = p.get_prize_layout();
				players.push({
					index: pi,
					deckCount: p.deck.length,
					handCount: p.hand.length,
					hand: pi === HUMAN ? p.hand.map((c) => this.cardView(c)) : [],       // the other hand stays hidden
					discard: p.discard_pile.map((c) => this.cardView(c)),
					lost: p.lost_zone.map((c) => this.cardView(c)),
					prizes: layout.map((c) => (c ? { faceUp: !!c.face_up, card: c.face_up ? this.cardView(c) : null } : null)),
					prizeCount: p.prizes.length,
					active: this.slotView(p.active_pokemon, true, pi),
					bench: p.bench.map((s) => this.slotView(s, false, pi)).filter(Boolean),
					vstarUsed: !!st.vstar_power_used[pi],
				});
			}
			const P = C.GameState.GamePhase;
			const phaseName = P.$find_key(st.phase) || "";
			return {
				phase: String(phaseName), turn: st.turn_number, current: st.current_player_index, first: st.first_player_index,
				stadium: this.cardView(st.stadium_card), stadiumOwner: st.stadium_owner_index,
				flags: { energy: st.energy_attached_this_turn, supporter: st.supporter_used_this_turn, stadium: st.stadium_played_this_turn, retreat: st.retreat_used_this_turn },
				players, over: this.over, seed: this.seed, deckNames: this.deckNames, level: this.level,
			};
		}

		// ------------------------------------------------------------ pumping the game forward
		// Returns what the UI has to do next: {type:"over"} | {type:"prompt", prompt} | {type:"main"} | {type:"ai"}.
		pending() {
			const st = this.gsm.game_state;
			if (this.over || st.is_game_over()) {
				if (!this.over) this.over = { winner: st.winner_index, reason: String(st.win_reason || "") };
				return { type: "over" };
			}
			const br = this.bridge;
			if (!br.has_pending_prompt()) this.resync();
			if (br.has_pending_prompt()) {
				const kind = String(br.get_pending_prompt_type());
				let owner = br.get_pending_prompt_owner();
				if (kind === "bench_limit_cleanup") owner = HUMAN;             // only left pending when the human has something to choose
				else if (kind === "amulet_of_hope_knockout" || kind === "powerglass_end_turn") owner = GD.int(br._dialog_data.$get("player", -1));
				if (owner === HUMAN) return { type: "prompt", prompt: this.describePrompt(kind) };
				return { type: "ai" };
			}
			if (st.phase !== C.GameState.GamePhase.MAIN) return { type: "ai" };
			return st.current_player_index === HUMAN ? { type: "main" } : { type: "ai" };
		}

		// The engine can be waiting for a decision that the bridge no longer shows (a rejected answer drops the
		// bridge-side prompt). Ask the engine what it is waiting for and put the prompt back.
		resync() {
			const gsm = this.gsm, br = this.bridge;
			let snap = null;
			try { snap = gsm.get_pending_decision_snapshot(); } catch (e) { return false; }
			if (!GD.isDict(snap) || snap.$is_empty()) return false;
			const kind = String(snap.$get("kind", ""));
			const owner = GD.int(snap.$get("owner_player_index", -1));
			const emit = (type, pairs) => { br._on_player_choice_required(type, GD.dict(pairs)); return br.has_pending_prompt(); };
			this.resyncs = (this.resyncs || 0) + 1;
			switch (kind) {
				case "choose_starting_player": return emit("starting_player_choice", [["chooser", owner]]);
				case "mulligan_extra_draw": return emit(kind, [["beneficiary", GD.int(snap.$get("beneficiary", owner))], ["mulligan_count", GD.int(snap.$get("mulligan_count", 1))]]);
				case "take_prize": return emit("take_prize", [["player", owner]]);
				case "send_out": return emit("send_out_pokemon", [["player", owner]]);
				case "heavy_baton_target": case "exp_share_target": {
					const d = snap.$duplicate(false);
					d.$set("player", owner);
					br._on_player_choice_required(kind, d);
					return br.has_pending_prompt();
				}
				case "powerglass_end_turn": {
					const steps = snap.$get("steps", []) || [];
					if (!steps.length) return !!gsm.recover_pending_decision_without_input(kind);
					return emit(kind, [["player", GD.int(snap.$get("effect_player_index", owner))], ["card", snap.$get("card", null)], ["slot", snap.$get("slot", null)], ["steps", steps]]);
				}
				case "tool_limit_cleanup": br._resume_tool_limit_cleanup(); return br.has_pending_prompt();
				case "bench_limit_cleanup": {
					const steps = snap.$get("steps", []) || [];
					if (!steps.length) return !!gsm.recover_pending_decision_without_input(kind);
					return false;
				}
			}
			return false;
		}
		// what the engine said about the last rejected answer (shown to the player), cleared on read
		takeFailure() {
			const br = this.bridge;
			const f = br.$get_meta("last_effect_commit_failure", null);
			if (!GD.isDict(f)) return null;
			br.$remove_meta("last_effect_commit_failure");
			return { kind: String(f.$get("kind", "")), reason: String(f.$get("interaction_validation_error", "") || "") };
		}

		// what the fifth level's looks came to so far (null for the other levels): kept with a saved match
		looks() { return this.ai && this.ai.$deep ? this.ai.$deep.made.map((l) => l.slice()) : null; }
		// The fifth level thinks before it moves, and that takes a moment. A page calls this before stepAI(), again
		// and again while it answers true: each call does a slice of the thinking (at least one copy of the table
		// played on, then as many as fit into `ms`) and comes back, so that the page can go on drawing in between.
		// stepAI() without it does all of the thinking at once - what comes of it is the same either way.
		thinkAI(ms) {
			const d = this.ai && this.ai.$deep;
			if (!d || this.over || this.error || this.replaying) return false;
			try {
				const st = this.gsm.game_state, br = this.bridge;
				if (st.is_game_over() || br.has_pending_prompt() || st.phase !== C.GameState.GamePhase.MAIN || st.current_player_index !== AI) return false;
				if (!d.job || d.job.n !== d.made.length || d.job.token !== d.token()) { if (!d.begin(this.ai, this.gsm)) return false; }
				const end = Date.now() + (Number(ms) || 0);
				do { if (d.advance()) return false; } while (Date.now() < end);
				return true;
			} catch (e) { d.job = null; return false; }
		}
		// one unit of non-human progress; returns false when nothing could be done
		stepAI() {
			let ok = false;
			try { ok = !!this.stepAIRaw(); GD.flushDeferred(); }
			catch (e) { this.error = e; this.emit({ type: "error", error: e }); return false; }
			return ok;
		}
		stepAIRaw() {
			const gsm = this.gsm, br = this.bridge, ai = this.ai, st = gsm.game_state;
			if (this.over || st.is_game_over()) return false;
			this.aiSteps++;
			this.chain = false;                    // what the player is asked next is a step of its own
			if (br.has_pending_prompt()) {
				const kind = String(br.get_pending_prompt_type());
				if (kind === "starting_player_choice") {
					const chooser = GD.int(br._dialog_data.$get("chooser", -1));
					this.clearPrompt();
					return gsm.resolve_starting_player_choice(chooser, true);
				}
				if (br.can_resolve_pending_prompt()) return br.resolve_pending_prompt();
				if (kind === "send_out") return !!ai.$call("_run_send_out_step", br, gsm);
				if (kind === "amulet_of_hope_knockout") { const pi = GD.int(br._dialog_data.$get("player", -1)); this.clearPrompt(); return gsm.resolve_amulet_of_hope_choice(pi, []); }
				if (kind === "effect_interaction" || kind === "heavy_baton_target" || kind === "exp_share_target") {
					if (ai.run_single_step(br, gsm)) return true;
					// an interaction the AI cannot answer: abandon it instead of freezing the table
					if (kind === "effect_interaction") { br._reset_effect_interaction(); return true; }
					return false;
				}
				if (kind === "retreat_energy" || kind === "retreat_bench") { this.clearPrompt(); return true; }
				return false;
			}
			if (st.phase === C.GameState.GamePhase.MAIN && gsm._resolve_mid_turn_knockouts()) return true;
			const cur = st.current_player_index;
			if (cur !== AI) return false;
			if (ai.run_single_step(br, gsm)) return true;
			if (st.phase === C.GameState.GamePhase.MAIN && st.current_player_index === AI && !br.has_pending_prompt()) { gsm.end_turn(AI); return true; }
			return false;
		}

		clearPrompt() { this.bridge._pending_choice = ""; this.bridge._dialog_data = GD.dict(); }
		// may these energies (card views from a retreat prompt) pay the retreat cost exactly?
		retreatSelectionValid(prompt, chosen) {
			try {
				const active = this.gsm.game_state.players[HUMAN].active_pokemon;
				return !!this.bridge._retreat_selection_is_valid(active, (chosen || []).map((c) => c.ref), prompt.cost);
			} catch (e) { return false; }
		}

		// ------------------------------------------------------------ prompts for the human
		describePrompt(kind) {
			const br = this.bridge, d = br._dialog_data, st = this.gsm.game_state;
			const me = st.players[HUMAN];
			if (kind === "starting_player_choice") return { kind, title: T("你赢了硬币，选择先攻还是后攻"), options: [{ label: T("我先攻"), value: true }, { label: T("我后攻"), value: false }] };
			if (kind === "mulligan_extra_draw") {
				const n = GD.int(d.$get("mulligan_count", 1));
				return { kind, title: T("对手起手没有基础宝可梦，重抽了 {0} 次。你可以多抽 {1} 张", n, n), count: n };
			}
			if (kind.indexOf("setup_active_") === 0) return { kind: "setup_active", title: T("选择 1 只基础宝可梦放到战斗场"), cards: Array.from(d.$get("basics", [])).map((c) => this.cardView(c)) };
			if (kind.indexOf("setup_bench_") === 0) return { kind: "setup_bench", title: T("可以再把基础宝可梦放到备战区（最多 5 只）"), cards: Array.from(d.$get("cards", [])).map((c) => this.cardView(c)) };
			if (kind === "take_prize") return { kind, title: T("拿取 1 张奖赏卡"), slots: me.get_prize_layout().map((c) => !!c) };
			if (kind === "send_out") return { kind, title: T("选择 1 只备战宝可梦派到战斗场"), slots: me.bench.map((s) => this.slotView(s, false, HUMAN)).filter(Boolean) };
			if (kind === "retreat_energy") {
				return { kind, title: T("选择撤退要弃掉的能量"), cost: GD.int(d.$get("retreat_cost", 0)), energies: Array.from(d.$get("energy_options", [])).map((c) => this.cardView(c)), cancel: true };
			}
			if (kind === "retreat_bench") return { kind, title: T("选择要换上来的备战宝可梦"), slots: Array.from(d.$get("bench", [])).map((s) => this.slotView(s, false, HUMAN)).filter(Boolean), cancel: true };
			if (kind === "heavy_baton_target" || kind === "exp_share_target") {
				return { kind, title: T("{0}：选择接收能量的备战宝可梦", String(d.$get("source_name", ""))), slots: Array.from(d.$get("bench", [])).map((s) => this.slotView(s, false, HUMAN)).filter(Boolean),
					energies: Array.from(d.$get("source_energy", [])).map((c) => this.cardView(c)), count: GD.int(d.$get("count", 1)), optional: kind === "exp_share_target" };
			}
			if (kind === "effect_interaction") return this.describeStep(br._pending_effect_steps[br._pending_effect_step_index], "effect_interaction");
			if (kind === "bench_limit_cleanup" || kind === "amulet_of_hope_knockout") {
				if (!this.multi || this.multi.kind !== kind || this.multi.data !== d) {
					if (kind === "bench_limit_cleanup" && br.$cleanup) this.multi = { kind, data: d, steps: br.$cleanup.steps, index: 0, ctx: br.$cleanup.ctx };
					else this.multi = { kind, data: d, steps: Array.from(d.$get("steps", []) || []).filter((x) => GD.isDict(x)), index: 0, ctx: GD.dict() };
				}
				if (!this.multi.steps.length) return { kind, title: T("\u7ee7\u7eed"), mode: "pick", items: [], display: [], min: 0, max: 0, utility: [], readonly: true, cancel: false };
				return this.describeStep(this.multi.steps[this.multi.index], kind);
			}
			return { kind, title: T("需要选择（{0}）", kind), unknown: true };
		}

		itemView(item, hidden) {
			if (hidden) return { t: "text", text: "" };
			if (item instanceof C.CardInstance) return { t: "card", card: this.cardView(item) };
			if (item instanceof C.PokemonSlot) {
				const st = this.gsm.game_state;
				let owner = -1, isActive = false;
				for (let pi = 0; pi < 2; pi++) {
					const p = st.players[pi];
					if (p.active_pokemon === item) { owner = pi; isActive = true; }
					if (p.bench.indexOf(item) >= 0) owner = pi;
				}
				const sv = this.slotView(item, isActive, owner);
				return sv ? { t: "slot", slot: sv } : { t: "text", text: "" };
			}
			if (item instanceof C.CardData) return { t: "text", text: item.name };
			if (GD.isDict(item)) {
				const src = item.$get("source_card", null) || item.$get("card", null);
				const out = { t: "text", text: "" };
				for (const k of ["label", "card_name", "pokemon_name", "name", "title"]) { const v = item.$get(k, null); if (v != null && String(v).trim() !== "") { out.text = String(v); break; } }
				if (src instanceof C.CardInstance) out.card = this.cardView(src);
				return out;
			}
			if (item === true) return { t: "text", text: T("\u662f") };
			if (item === false) return { t: "text", text: T("\u5426") };
			return { t: "text", text: item == null ? "" : GD.str(item) };
		}

		describeStep(step, kind) {
			const br = this.bridge;
			const g = (k, d) => step.$get(k, d);
			const arr = (k) => { const v = g(k, null); return Array.isArray(v) ? v : []; };
			const items = arr("items");
			const labels = arr("labels");
			const ui = String(g("ui_mode", ""));
			const scope = String(g("visible_scope", "") || g("source_visible_scope", ""));
			const hidden = /_hidden$/.test(scope);
			const effectKind = kind === "effect_interaction" ? String(br._pending_effect_kind || "") : kind;
			const actor = kind === "effect_interaction" ? br._pending_effect_player_index : HUMAN;
			const own = kind === "effect_interaction" && actor === HUMAN && ["trainer", "play_stadium", "ability", "stadium", "attack", "granted_attack"].indexOf(effectKind) >= 0;
			const cancelEmpty = kind === "effect_interaction" && !!GD.t(g("cancel_resolves_empty", false));
			const p = {
				kind, effectKind, actor, stepId: String(g("id", "")), title: String(g("title", "") || T("\u8bf7\u9009\u62e9")), ui, scope, hidden,
				min: GD.int(g("min_select", 1)), max: GD.int(g("max_select", 1)),
				cancel: (own && !!GD.t(g("allow_cancel", true))) || cancelEmpty, cancelEmpty,
				source: (kind === "effect_interaction" && br._pending_effect_card) ? this.cardView(br._pending_effect_card) : null,
				utility: arr("utility_actions").filter((u) => GD.isDict(u)).map((u) => {
					let indices = [];
					if (u.$has("selected_indices")) indices = Array.from(u.$get("selected_indices", []) || []).map(Number);
					else if (GD.int(u.$get("index", -1)) >= 0) indices = [GD.int(u.$get("index", -1))];
					return { label: String(u.$get("label", T("\u7ee7\u7eed"))), indices };
				}),
				clickable: !!GD.t(g("card_click_selectable", true)),
			};
			const subject = g("pokemon_card", null);
			if (subject instanceof C.CardInstance && !hidden) p.subject = this.cardView(subject);
			if (ui === "counter_distribution") {
				p.mode = "counters";
				p.total = GD.int(g("total_counters", 0));
				p.targets = arr("target_items").map((it) => this.itemView(it));
				const tl = arr("target_labels");
				p.targets.forEach((t, i) => { t.label = tl[i] != null ? String(tl[i]) : ""; });
				p.maxAssignments = GD.int(g("max_assignments", 0));
				p.maxPerTarget = GD.int(g("max_assignments_per_target", 0));
				p.allowPartial = !!GD.t(g("allow_partial", false));
			} else if (ui === "card_assignment") {
				p.mode = "assign";
				const src = arr("source_items");
				p.sources = src.map((it) => this.itemView(it, hidden));
				const sl = arr("source_labels");
				p.sources.forEach((v, i) => { v.label = sl[i] != null ? String(sl[i]) : ""; });
				p.targets = arr("target_items").map((it) => this.itemView(it));
				const tl = arr("target_labels");
				p.targets.forEach((v, i) => { v.label = tl[i] != null ? String(tl[i]) : ""; });
				// optional "whole zone" view: every visible card, with the ones that cannot be chosen marked
				const vis = arr("source_card_items"), visIdx = arr("source_card_indices"), visLab = arr("source_choice_labels");
				if (vis.length && vis.length === visIdx.length && !hidden) {
					p.display = vis.map((it, i) => Object.assign(this.itemView(it), { index: GD.int(visIdx[i]), label: visLab[i] != null ? String(visLab[i]) : "" }));
				} else {
					p.display = p.sources.map((v, i) => Object.assign({}, v, { index: i }));
				}
				p.maxPerTarget = GD.int(g("max_assignments_per_target", 0));
				p.singleTarget = !!GD.t(g("single_target_only", false));
				p.max = GD.int(g("max_select", src.length));
				p.min = GD.int(g("min_select", 0));
				const ex = g("source_exclude_targets", null);
				p.exclude = {};
				if (GD.isDict(ex)) for (const k of ex.$keys()) p.exclude[String(k)] = Array.from(ex.$get(k, []) || []).map(Number);
			} else {
				p.mode = (!hidden && items.length && items.every((it) => it instanceof C.PokemonSlot)) ? "slots" : "pick";
				if (p.max <= 0 && !(p.min === 0 && g("max_select", null) === 0)) p.max = items.length;
				if (p.max > items.length) p.max = items.length;
				if (p.min > p.max) p.min = p.max;
				p.items = items.map((it, i) => Object.assign(this.itemView(it, hidden), { label: labels[i] != null ? String(labels[i]) : "", index: i }));
				const vis = arr("card_items"), visIdx = arr("card_indices"), visLab = arr("choice_labels");
				if (vis.length && vis.length === visIdx.length && !hidden) {
					p.display = vis.map((it, i) => Object.assign(this.itemView(it), { index: GD.int(visIdx[i]), label: visLab[i] != null ? String(visLab[i]) : "" }));
				} else {
					p.display = p.items;
				}
				const groups = arr("card_groups");
				if (groups.length && !hidden) {
					p.groups = groups.filter((x) => GD.isDict(x)).map((x) => {
						const slot = x.$get("slot", null);
						const iv = slot instanceof C.PokemonSlot ? this.itemView(slot) : null;
						// (one effect of the engine names the cards of a group only as "energy_indices": up to 1.12.0 its cards
						// came up without the Pokémon they are on as a heading)
						return { slot: iv && iv.slot ? iv.slot : null, indices: Array.from(x.$get("card_indices", null) || x.$get("energy_indices", []) || []).map(Number) };
					});
				}
				p.readonly = p.max === 0;
			}
			// (2.0.0) a card that is attached to a Pokémon in play says which one (`on`): the interface lays equal cards
			// of a choice on one another, but never across Pokémon
			const where = this.attachedTo();
			const mark = (list) => { for (const e of list || []) if (e && e.t === "card" && e.card && e.card.ref) { const k = where.get(e.card.ref); if (k) e.on = k; } };
			mark(p.display); mark(p.items); mark(p.sources);
			return p;
		}
		// every card that lies on a Pokémon in play (Energy, tools, the cards it evolved from) -> the interface's key of that Pokémon
		attachedTo() {
			const map = new Map(), st = this.gsm.game_state;
			for (let pi = 0; pi < 2; pi++) {
				const p = st.players[pi];
				for (const slot of [p.active_pokemon].concat(Array.from(p.bench))) {
					if (!slot || !slot.get_top_card()) continue;
					const k = uiKey(slot);
					for (const c of slot.attached_energy) map.set(c, k);
					for (const c of slot.get_attached_tools()) map.set(c, k);
					for (const c of slot.pokemon_stack) map.set(c, k);
				}
			}
			return map;
		}

		// answer = depends on prompt.kind; returns true when accepted
		answer(prompt, answer) {
			const enc = this.encodeAnswer(prompt, answer);
			// a choice no action of the player's led to begins a step: what the table looked like then is noted
			const st = this.gsm.game_state;
			const what = { kind: "choice:" + prompt.kind, name: "", key: this.chain ? null : this.tableKey("prompt:" + prompt.kind + "/" + (prompt.stepId || "")), turn: st.turn_number, who: st.current_player_index };
			const ok = this.answerRaw(prompt, answer);
			if (ok) this.record(["p", prompt.kind + "/" + (prompt.stepId || ""), enc], what);
			return ok;
		}
		record(entry, what) {
			this.note(entry, what);
			if (!this.replaying) this.emit({ type: "input", entry });
		}
		// an input goes into the journal; a new step begins with an action, and with a choice no action of the
		// player's led to
		note(entry, what) {
			// (turn, who: the turn the step was made in and whose turn that was - a recording lists its steps by them)
			if (entry[0] === "a" || !this.chain) this.steps.push({ at: this.journal.length, kind: what ? what.kind : "", name: what ? what.name : "", key: what && what.key ? what.key : null, turn: what ? what.turn | 0 : 0, who: what && what.who != null ? what.who : -1 });
			if (entry[0] === "a") this.chain = true;
			this.journal.push(entry);
		}
		// what an action is called when it is taken back: its kind and the card, attack or Ability it is about -
		// and what the table looked like before it (asked for before the action is carried out)
		actWhat(a) {
			let name = "";
			if (a.kind === "attack" || a.kind === "granted_attack" || a.kind === "use_ability") name = String(a.name || "");
			else if (a.card && a.card.card_data) name = String(a.card.card_data.name || "");
			const st = this.gsm.game_state;
			return { kind: a.kind, name: name, key: this.tableKey("main"), turn: st.turn_number, who: st.current_player_index };
		}
		// What the player has before them, as one short string: everything on the table they can see, how much has
		// happened, and what is asked of them (`tag`). Two moments with the same key cannot be told apart at the table.
		tableKey(tag) {
			let t = "";
			// without what only the program holds on to: the engine's own objects, and the numbers the interface knows the places on the table by
			try { t = JSON.stringify(this.snapshot(), (k, v) => (k === "ref" || k === "key" ? undefined : v)); } catch (e) { return null; }
			let h1 = 0x811c9dc5, h2 = 7;
			for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = (Math.imul(h2, 31) + c) | 0; }
			return (h1 >>> 0).toString(36) + "." + (h2 >>> 0).toString(36) + "." + t.length + "|" + (this.logCount || 0) + "|" + tag;
		}
		// the key of the table as it is now (kept until something happens)
		nowKey() {
			let tag = "";
			try { const p = this.pending(); tag = p.type === "prompt" ? "prompt:" + p.prompt.kind + "/" + (p.prompt.stepId || "") : p.type; } catch (e) { return null; }
			const at = this.journal.length + ":" + this.aiSteps + ":" + (this.logCount || 0) + ":" + tag;
			if (this.keyAt !== at) { this.keyAt = at; this.keyIs = this.tableKey(tag); }
			return this.keyIs;
		}
		// The last step of the player: { cut: the journal up to here stays, kind, name }, or null when there is none.
		// A step that left the table as it was when it began - something started and called off again - is not what
		// "back" means: the step before it is. After giving up, the giving up is what is taken back.
		lastStep() {
			if (this.gaveUp) return { cut: this.journal.length, kind: "concede", name: "" };
			let k = this.steps.length - 1;
			if (k < 0) return null;
			const now = this.error ? null : this.nowKey();
			while (k >= 0 && now && this.steps[k].key === now) k--;
			if (k < 0) return null;
			const s = this.steps[k];
			return { cut: s.at, kind: s.kind, name: s.name };
		}
		// the opponent's moves up to the player's next decision, without telling anybody (after a replay)
		catchUp() {
			const was = this.replaying;
			this.replaying = true;
			let guard = 0;
			try {
				while (guard++ < 5000 && !this.error) {
					let p = null;
					try { p = this.pending(); } catch (e) { this.error = e; break; }
					if (p.type !== "ai" || !this.stepAI()) break;
				}
			} finally { this.replaying = was; }
		}
		encodeAnswer(prompt, answer) {
			const idOf = (list, v) => (v ? list.findIndex((x) => x === v || (x.id !== undefined && x.id === v.id) || (x.key !== undefined && x.key === v.key)) : -1);
			switch (prompt.kind) {
				case "starting_player_choice": case "mulligan_extra_draw": return !!answer;
				case "setup_active": return idOf(prompt.cards, answer);
				case "setup_bench": return (answer || []).map((c) => idOf(prompt.cards, c));
				case "take_prize": return Number(answer);
				case "send_out": case "heavy_baton_target": return idOf(prompt.slots, answer);
				case "retreat_energy": return answer === null ? null : (answer || []).map((c) => idOf(prompt.energies, c));
				case "retreat_bench": return answer === null ? null : idOf(prompt.slots, answer);
				case "exp_share_target": return answer === null ? null : { s: idOf(prompt.slots, answer.slot), e: answer.energy ? idOf(prompt.energies, answer.energy) : -1 };
			}
			return answer === null ? null : JSON.parse(JSON.stringify(answer));       // step prompts already answer in plain indices
		}
		decodeAnswer(prompt, enc) {
			const at = (list, i) => (Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : undefined);
			switch (prompt.kind) {
				case "starting_player_choice": case "mulligan_extra_draw": return !!enc;
				case "setup_active": return at(prompt.cards, enc);
				case "setup_bench": return (enc || []).map((i) => at(prompt.cards, i)).filter(Boolean);
				case "take_prize": return Number(enc);
				case "send_out": case "heavy_baton_target": return at(prompt.slots, enc);
				case "retreat_energy": return enc === null ? null : (enc || []).map((i) => at(prompt.energies, i)).filter(Boolean);
				case "retreat_bench": return enc === null ? null : at(prompt.slots, enc);
				case "exp_share_target": return enc === null ? null : { slot: at(prompt.slots, enc.s), energy: at(prompt.energies, enc.e) || null };
			}
			return enc;
		}
		answerRaw(prompt, answer) {
			const gsm = this.gsm, br = this.bridge;
			return this.guard(() => {
				const kind = prompt.kind;
				if (kind === "starting_player_choice") {
					const chooser = GD.int(br._dialog_data.$get("chooser", -1));
					this.clearPrompt();
					return gsm.resolve_starting_player_choice(chooser, !!answer);
				}
				if (kind === "mulligan_extra_draw") {
					const b = GD.int(br._dialog_data.$get("beneficiary", -1));
					this.clearPrompt();
					gsm.resolve_mulligan_choice(b, !!answer);
					return true;
				}
				if (kind === "setup_active") {
					const card = answer && answer.ref;
					if (!card) return false;
					this.clearPrompt();
					if (!gsm.setup_place_active_pokemon(HUMAN, card)) { br._show_setup_active_dialog(HUMAN); return false; }
					br._after_setup_active(HUMAN);
					return true;
				}
				if (kind === "setup_bench") {
					// answer: array of cards (possibly empty) = everything to bench, then done
					this.clearPrompt();
					for (const c of answer || []) gsm.setup_place_bench_pokemon(HUMAN, c.ref);
					br._after_setup_bench(HUMAN);
					return true;
				}
				if (kind === "take_prize") {
					this.clearPrompt();
					if (gsm.resolve_take_prize(HUMAN, Number(answer))) return true;
					br._pending_choice = "take_prize"; br._dialog_data = GD.dict([["player", HUMAN]]);
					return false;
				}
				if (kind === "send_out") {
					const slot = answer && answer.ref;
					if (!slot) return false;
					const keep = br._dialog_data;
					this.clearPrompt();
					if (gsm.send_out_pokemon(HUMAN, slot)) return true;
					br._pending_choice = "send_out"; br._dialog_data = keep;
					return false;
				}
				if (kind === "retreat_energy") {
					if (answer === null) { this.clearPrompt(); return true; }
					const active = gsm.game_state.players[HUMAN].active_pokemon;
					const chosen = (answer || []).map((c) => c.ref);
					const cost = GD.int(br._dialog_data.$get("retreat_cost", 0));
					if (!br._retreat_selection_is_valid(active, chosen, cost)) return false;
					br._show_retreat_bench_choice(HUMAN, chosen);
					return true;
				}
				if (kind === "retreat_bench") {
					if (answer === null) { this.clearPrompt(); return true; }
					const discard = Array.from(br._dialog_data.$get("energy_discard", []));
					const keep = br._dialog_data;
					this.clearPrompt();
					if (gsm.retreat(HUMAN, discard, answer.ref)) return true;
					br._pending_choice = "retreat_bench"; br._dialog_data = keep;
					return false;
				}
				if (kind === "heavy_baton_target") {
					this.clearPrompt();
					return gsm.resolve_heavy_baton_choice(HUMAN, answer.ref);
				}
				if (kind === "exp_share_target") {
					const d = br._dialog_data;
					const energies = Array.from(d.$get("source_energy", []));
					this.clearPrompt();
					if (answer === null) return gsm.resolve_exp_share_choice(HUMAN, null, null);
					return gsm.resolve_exp_share_choice(HUMAN, answer.slot.ref, (answer.energy && answer.energy.ref) || energies[0] || null);
				}
				if (kind === "effect_interaction") {
					if (answer === null) {
						if (prompt.cancelEmpty) { br._handle_effect_interaction_choice([]); return true; }   // "cancel" = decline, the game moves on
						if (!prompt.cancel) return false;
						br._reset_effect_interaction();
						return true;
					}
					return this.commitStep(prompt, answer, (ctxValue) => {
						if (prompt.mode === "pick" || prompt.mode === "slots") br._handle_effect_interaction_choice(ctxValue);
						else br._commit_effect_assignment_selection(ctxValue);
					});
				}
				if (kind === "bench_limit_cleanup" || kind === "amulet_of_hope_knockout") {
					const m = this.multi;
					if (!m) return false;
					if (m.steps.length) {
						const step = m.steps[m.index];
						const ok = this.commitStep(prompt, answer, (ctxValue) => {
							let v = ctxValue;
							if (prompt.mode === "pick" || prompt.mode === "slots") { const items = Array.from(step.$get("items", []) || []); v = Array.from(ctxValue).map((i) => items[i]); }
							m.ctx.$set(String(step.$get("id", "step_" + m.index)), v);
						});
						if (!ok) return false;
						m.index++;
						if (m.index < m.steps.length) return true;
					}
					const d = br._dialog_data;
					const pi = GD.int(d.$get("player", -1));
					this.multi = null;
					br.$cleanup = null;
					this.clearPrompt();
					if (kind === "bench_limit_cleanup") gsm.enforce_current_bench_limits("bench_limit_cleanup", pi, "", -1, [m.ctx]);
					else gsm.resolve_amulet_of_hope_choice(pi, [m.ctx]);
					return true;
				}
				return false;
			});
		}

		commitStep(prompt, answer, commit) {
			if (prompt.mode === "pick" || prompt.mode === "slots") {
				const idx = Array.from(new Set((answer || []).map(Number))).filter((i) => Number.isInteger(i) && i >= 0 && i < prompt.items.length);
				if (idx.length !== (answer || []).length) return false;
				if (idx.length < prompt.min || idx.length > prompt.max) return false;
				commit(idx);
				return true;
			}
			if (prompt.mode === "assign") {
				// answer: [{source: i, target: j}]
				const list = (answer || []).filter((a) => a && a.source >= 0 && a.source < prompt.sources.length && a.target >= 0 && a.target < prompt.targets.length);
				if (list.length < prompt.min || (prompt.max > 0 && list.length > prompt.max)) return false;
				const usedSrc = new Set();
				const perTarget = {};
				const step = this.currentStep(prompt);
				const src = Array.from(step.$get("source_items", [])), tgt = Array.from(step.$get("target_items", []));
				const out = [];
				for (const a of list) {
					if (usedSrc.has(a.source)) return false;
					usedSrc.add(a.source);
					perTarget[a.target] = (perTarget[a.target] || 0) + 1;
					if (prompt.maxPerTarget > 0 && perTarget[a.target] > prompt.maxPerTarget) return false;
					if ((prompt.exclude[String(a.source)] || []).indexOf(a.target) >= 0) return false;
					out.push(GD.dict([["source_index", a.source], ["source", src[a.source]], ["target_index", a.target], ["target", tgt[a.target]]]));
				}
				if (prompt.singleTarget && Object.keys(perTarget).length > 1) return false;
				commit(out);
				return true;
			}
			if (prompt.mode === "counters") {
				// answer: [{target: j, counters: n}]
				const list = (answer || []).filter((a) => a && a.target >= 0 && a.target < prompt.targets.length && a.counters > 0);
				const total = list.reduce((s, a) => s + a.counters, 0);
				if (total > prompt.total) return false;
				if (total < prompt.total && !prompt.allowPartial) return false;
				if (prompt.maxAssignments > 0 && list.length > prompt.maxAssignments) return false;
				const step = this.currentStep(prompt);
				const tgt = Array.from(step.$get("target_items", []));
				commit(list.map((a) => GD.dict([["target_index", a.target], ["target", tgt[a.target]], ["amount", a.counters * 10]])));
				return true;
			}
			return false;
		}
		currentStep(prompt) {
			if (prompt.kind === "effect_interaction") return this.bridge._pending_effect_steps[this.bridge._pending_effect_step_index];
			return this.multi.steps[this.multi.index];
		}

		// ------------------------------------------------------------ the human's main-phase options
		// Everything the rules allow right now. (The AI's own action builder is not used for this: it also drops
		// moves the AI cannot resolve by itself, e.g. playing a search card that is going to find nothing.)
		live(slot) {
			if (!slot || !slot.get_top_card()) return false;
			const ep = this.gsm.effect_processor, st = this.gsm.game_state;
			return ep.get_effective_max_hp(slot, st) > 0 && ep.get_effective_remaining_hp(slot, st) > 0;
		}
		canPlayTrainer(card) {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator;
			const type = String(card.card_data.card_type);
			if (type === "Item" && !rv.can_play_item(st, HUMAN, card, ep)) return false;
			if (type === "Supporter" && !rv.can_play_supporter(st, HUMAN, card, ep) && !gsm._can_play_supporter_exception(HUMAN, card)) return false;
			if (type !== "Item" && type !== "Supporter") return false;
			const effect = ep.get_effect(card.card_data.effect_id);
			return !effect || !!effect.can_execute(card, st);
		}
		myTurn() {
			const st = this.gsm.game_state;
			return !this.over && st.phase === C.GameState.GamePhase.MAIN && st.current_player_index === HUMAN && !this.bridge.has_pending_prompt();
		}
		legal() {
			if (!this.myTurn()) return [];
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator, me = st.players[HUMAN];
			const slots = [me.active_pokemon].concat(me.bench).filter((s) => this.live(s));
			const out = [];
			const push = (kind, o) => {
				const a = Object.assign({ kind }, o);
				if (a.card) a.cardId = a.card.instance_id;
				if (a.slot) a.slotKey = uiKey(a.slot);
				out.push(a);
			};
			try {
				for (const card of me.hand) {
					const cd = card && card.card_data;
					if (!cd) continue;
					const type = String(cd.card_type);
					if (cd.is_energy() && rv.can_attach_energy(st, HUMAN, card, ep)) for (const s of slots) push("attach_energy", { card, slot: s });
					if (type === "Tool") for (const s of slots) if (rv.can_attach_tool(st, HUMAN, s, ep, card)) push("attach_tool", { card, slot: s });
					if (rv.can_play_basic_to_bench(st, HUMAN, card, ep)) push("play_basic_to_bench", { card });
					if (cd.is_pokemon()) for (const s of slots) if (rv.can_evolve(st, HUMAN, s, card, ep)) push("evolve", { card, slot: s });
					if ((type === "Item" || type === "Supporter") && this.canPlayTrainer(card)) push("play_trainer", { card });
					if (type === "Stadium" && rv.can_play_stadium(st, HUMAN, card, ep)) push("play_stadium", { card });
				}
				if (st.stadium_card && gsm.can_use_stadium_effect(HUMAN)) push("use_stadium_effect", { card: st.stadium_card });
				for (const s of slots) for (const ab of this.abilityInfo(s)) if (ab.can) push("use_ability", { slot: s, abilityIndex: ab.index, name: ab.name });
				if (this.retreatWhyNot() === "") push("retreat", { slot: me.active_pokemon });
				for (const at of this.attackInfo()) {
					if (!at.can) continue;
					if (at.granted) push("granted_attack", { slot: me.active_pokemon, granted: at.granted, name: at.name });
					else push("attack", { slot: me.active_pokemon, attackIndex: at.index, name: at.name });
				}
			} catch (e) { this.error = e; this.emit({ type: "error", error: e }); }
			push("end_turn", {});
			return out;
		}
		// every ability on one of my Pokémon (its own and the ones a tool grants), usable or not
		abilityInfo(slot) {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor;
			const out = [];
			if (!slot || !slot.get_top_card()) return out;
			const cd = slot.get_card_data();
			const mine = this.myTurn() && slot.get_top_card().owner_index === HUMAN;
			ep.register_pokemon_card(cd);
			const one = (i, name, text, source) => {
				let can = false, reason = "";
				if (mine) {
					try { can = !!ep.can_use_ability(slot, st, i) && !!ep.get_ability_source_card(slot, i, st) && !!ep.get_ability_effect(slot, i, st); } catch (e) { can = false; }
					if (!can) { try { reason = String(ep.get_ability_unusable_reason(slot, st, i) || ""); } catch (e) { reason = ""; } }
				}
				// (a fossil - an Item lying on the Bench as a Pokémon, cardfx.js - can be discarded by its own rule: no Ability)
				out.push({ index: i, name, text, source, can, reason, rule: !source && !!cd.pz_fossil });
			};
			const abilities = cd.abilities;
			for (let i = 0; i < abilities.length; i++) one(i, String(abilities[i].$get("name", "")), String(abilities[i].$get("text_zh", "") || abilities[i].$get("text", "")), "");
			let granted = [];
			try { granted = ep.get_granted_abilities(slot, st); } catch (e) { granted = []; }
			for (const g of granted) {
				const i = GD.int(g.$get("ability_index", -1));
				if (i < 0) continue;
				const src = g.$get("source_card", null);
				one(i, String(g.$get("name", "") || ""), src && src.card_data ? String(src.card_data.description || "") : "", src && src.card_data ? String(src.card_data.name) : "");
			}
			return out;
		}
		// every attack my active Pokémon could declare (printed ones and granted ones), with why not when it cannot
		attackInfo() {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator;
			const active = st.players[HUMAN].active_pokemon;
			if (!active || !active.get_top_card()) return [];
			const mine = this.myTurn();
			const out = [];
			const attacks = active.get_attacks();
			for (let i = 0; i < attacks.length; i++) {
				const a = attacks[i];
				let can = false, reason = "", dmg = null;
				if (mine) {
					try { can = !!gsm.can_use_attack(HUMAN, i); if (!can) reason = String(gsm.get_attack_unusable_reason(HUMAN, i) || ""); } catch (e) { can = false; }
					try { dmg = gsm.get_attack_preview_damage(HUMAN, i); } catch (e) { dmg = null; }
				}
				const text = String(a.$get("text", "")), damage = String(a.$get("damage", ""));
				// (lowEnergy: the engine's reason is that the Energy is not enough - `lack` then says what is missing)
				out.push({ index: i, name: String(a.$get("name", "")), cost: String(a.$get("cost", "")), damage, text, can, reason, preview: dmg,
					lack: this.energyLack(active, a), lowEnergy: reason.indexOf(Z("能量不足")) === 0, ko: mine ? this.knocksOut(dmg, damage, text) : 0 });
			}
			let granted = [];
			try { granted = ep.get_granted_attacks(active, st); } catch (e) { granted = []; }
			for (const ga of granted) {
				let can = false, reason = "";
				if (mine) {
					try { can = !!rv.can_use_granted_attack(st, HUMAN, active, ga, ep); if (!can) reason = String(rv.get_granted_attack_unusable_reason(st, HUMAN, active, ga, ep) || ""); } catch (e) { can = false; }
				}
				out.push({ index: -1, granted: ga, name: String(ga.$get("name", "")), cost: String(ga.$get("cost", "")), damage: String(ga.$get("damage", "")), text: String(ga.$get("text_zh", "") || ga.$get("text", "")), can, reason, preview: null, source: String(ga.$get("source_name", "") || "") });
			}
			return out;
		}
		// Would this much damage knock out the opponent's Active Pokémon as it stands? 0: no; 1: yes, as far as the
		// engine can tell beforehand (weakness, resistance and what is in play are counted); 2: yes, if the coin the
		// attack's text speaks of falls the right way. (The engine could say whether an attack's damage is called
		// off, but some attacks decide that with a coin, and asking would flip it: so the text is read instead.)
		knocksOut(dmg, printed, text) {
			try {
				const st = this.gsm.game_state, def = st.players[AI].active_pokemon;
				if (dmg == null || !(dmg > 0) || !def || !def.get_top_card()) return 0;
				if (dmg < this.gsm.effect_processor.get_effective_remaining_hp(def, st)) return 0;
				const coin = text.indexOf(Z("硬币")) >= 0 || /\bcoins?\b/i.test(text);
				return coin && (text.indexOf(Z("失败")) >= 0 || /[×xX+\-]/.test(printed)) ? 2 : 1;
			} catch (e) { return 0; }
		}
		// What the Energy attached to a Pokémon still lacks for one of its attacks, counted the way the engine counts
		// when it decides whether the attack can be used (RuleValidator.has_enough_energy: special Energy that counts
		// as several or as any type, and whatever makes the attack cheaper): { R: 1, C: 2 } - {} when nothing is
		// lacking, null when it cannot be told.
		energyLack(slot, attack) {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator;
			try {
				let cost = String(C.CardData.normalize_attack_cost(attack.$get("cost", "")));
				const less = GD.int(ep.get_attack_colorless_cost_modifier(slot, attack, st));
				if (less < 0) cost = String(rv._remove_cost_symbols(cost, "C", -less)); else for (let i = 0; i < less; i++) cost += "C";
				const any = GD.int(ep.get_attack_any_cost_modifier(slot, attack, st));
				const ways = any < 0 ? Array.from(rv._get_all_any_cost_removals(cost, -any)).map(String) : [cost];
				let best = null, bestN = 0;
				for (const c of ways) {
					const l = this.lackFor(slot, c), n = Object.keys(l).reduce((s, k) => s + l[k], 0);
					if (!best || n < bestN) { best = l; bestN = n; }
				}
				return best || {};
			} catch (e) { return null; }
		}
		lackFor(slot, cost) {
			const st = this.gsm.game_state, ep = this.gsm.effect_processor;
			const need = {}, have = {}, pools = [], lack = {};
			for (const ch of cost) need[ch] = (need[ch] || 0) + 1;
			let plain = 0, wild = 0;
			for (const en of slot.attached_energy) {
				let t = String(ep.get_energy_type(en, st));
				const n = GD.int(ep.get_energy_colorless_count(en, st));
				const types = Array.from(ep.get_energy_types(en, st)).map(String);
				if (types.length > 1) { pools.push({ types, left: n }); continue; }         // Energy of several types at once
				if (t === "") t = "C";
				if (t === "ANY") wild += n; else if (t === "C") plain += n; else have[t] = (have[t] || 0) + n;
			}
			let rest = plain;
			for (const k of Object.keys(need)) {
				if (k === "C") continue;
				const owned = have[k] || 0;
				let miss = need[k] - owned;
				if (miss > 0) {
					for (const p of pools) { if (miss <= 0) break; if (p.types.indexOf(k) < 0 || p.left <= 0) continue; const u = Math.min(miss, p.left); miss -= u; p.left -= u; }
					const u = Math.min(wild, miss);
					wild -= u; miss -= u;
					if (miss > 0) lack[k] = miss;
				}
				rest += Math.max(0, owned - need[k]);
			}
			for (const p of pools) rest += p.left;
			for (const k of Object.keys(have)) if (!Object.prototype.hasOwnProperty.call(need, k)) rest += have[k];
			rest += wild;
			if ((need.C || 0) > rest) lack.C = need.C - rest;
			return lack;
		}
		// the attacks printed on one of the Pokémon in play, with what its Energy still lacks for each (the Bench:
		// which of them is ready)
		attacksOf(slot) {
			const out = [];
			if (!slot || !slot.get_top_card()) return out;
			let attacks = [];
			try { attacks = slot.get_attacks(); } catch (e) { return out; }
			for (let i = 0; i < attacks.length; i++) {
				const a = attacks[i];
				out.push({ index: i, name: String(a.$get("name", "")), cost: String(a.$get("cost", "")), damage: String(a.$get("damage", "")), lack: this.energyLack(slot, a) });
			}
			return out;
		}
		// why a hand card cannot be used right now ("" when the engine has no specific reason)
		whyNot(card) {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator, me = st.players[HUMAN];
			if (this.over) return "";
			if (this.bridge.has_pending_prompt()) return "";
			if (st.current_player_index !== HUMAN || st.phase !== C.GameState.GamePhase.MAIN) return T("\u73b0\u5728\u4e0d\u662f\u4f60\u7684\u56de\u5408");
			const cd = card && card.card_data;
			if (!cd) return "";
			const type = String(cd.card_type);
			const s = (v) => (v == null ? "" : String(v));
			try {
				if (cd.is_energy()) return s(rv.get_attach_energy_unusable_reason(st, HUMAN, card, ep));
				if (type === "Supporter" || type === "Item") {
					const r = type === "Supporter" ? (gsm._can_play_supporter_exception(HUMAN, card) ? "" : s(rv.get_play_supporter_unusable_reason(st, HUMAN, card, ep))) : s(rv.get_play_item_unusable_reason(st, HUMAN, card, ep));
					if (r) return r;
					const effect = ep.get_effect(cd.effect_id);
					if (effect && !effect.can_execute(card, st)) return s(effect.get_unusable_reason(card, st)) || T("\u73b0\u5728\u6ca1\u6709\u53ef\u4ee5\u751f\u6548\u7684\u5bf9\u8c61");
					return "";
				}
				if (type === "Stadium") return s(rv.get_play_stadium_unusable_reason(st, HUMAN, card, ep));
				const slots = [me.active_pokemon].concat(me.bench).filter((x) => this.live(x));
				if (type === "Tool") {
					for (const sl of slots) { const r = s(rv.get_attach_tool_unusable_reason(st, HUMAN, sl, ep, card)); if (r) return r; }
					return "";
				}
				if (cd.is_pokemon()) {
					if (cd.is_basic_pokemon()) return s(rv.get_play_basic_to_bench_unusable_reason(st, HUMAN, card, ep));
					const from = s(cd.evolves_from);
					let first = "";
					for (const sl of slots) {
						const r = s(rv.get_evolve_unusable_reason(st, HUMAN, sl, card, ep));
						if (!first) first = r;
						if (from && sl.get_pokemon_name() === from && r) return r;
					}
					return first;
				}
			} catch (e) { return ""; }
			return "";
		}
		retreatWhyNot() {
			const gsm = this.gsm, st = gsm.game_state, ep = gsm.effect_processor, rv = gsm.rule_validator;
			try {
				const r = String(rv.get_retreat_unusable_reason(st, HUMAN, ep) || "");
				if (r) return r;
				const active = st.players[HUMAN].active_pokemon;
				const cost = ep.get_effective_retreat_cost(active, st);
				if (!rv.has_enough_energy_to_retreat(active, active.attached_energy, cost, ep, st)) return T("能量不够支付撤退费用（需要 {0} 个）。", cost);
				return "";
			} catch (e) { return T("\u5f53\u524d\u65e0\u6cd5\u64a4\u9000\u3002"); }
		}

		// act: one entry from legal(); returns true when the engine accepted it
		act(a) {
			const sig = this.actSig(a);
			let index = -1;
			if (!this.replaying) { const list = this.legal(); index = list.findIndex((x) => this.actSig(x) === sig); }
			const what = this.actWhat(a);
			const ok = this.actRaw(a);
			if (ok && !this.replaying) this.record(["a", index, sig], what);
			return ok;
		}
		actSig(a) {
			const st = this.gsm.game_state, me = st.players[HUMAN];
			let where = "";
			if (a.slot) where = a.slot === me.active_pokemon ? "A" : "B" + me.bench.indexOf(a.slot);
			return a.kind + "|" + (a.card ? a.card.instance_id : "") + "|" + where + "|" + (a.abilityIndex == null ? "" : a.abilityIndex) + "|" + (a.attackIndex == null ? "" : a.attackIndex) + "|" + (a.kind === "granted_attack" ? (a.name || "") : "");
		}
		// Replays a journal recorded by an earlier run of the same match (same decks, seed and first-player option).
		// Stops quietly at the first entry that no longer fits; whatever was applied is a valid game state.
		replay(journal, maxSteps) {
			this.replaying = true;
			let applied = 0, guard = 0;
			const limit = maxSteps || 200000;
			try {
				while (applied < journal.length && guard++ < limit) {
					const p = this.pending();
					if (p.type === "over") break;
					if (p.type === "ai") { if (!this.stepAI()) break; continue; }
					const e = journal[applied];
					if (p.type === "prompt") {
						if (e[0] !== "p" || e[1] !== p.prompt.kind + "/" + (p.prompt.stepId || "")) break;
						if (!this.answer(p.prompt, this.decodeAnswer(p.prompt, e[2]))) break;
					} else {
						if (e[0] !== "a") break;
						const list = this.legal();
						let a = list[e[1]];
						if (!a || this.actSig(a) !== e[2]) a = list.find((x) => this.actSig(x) === e[2]);
						if (!a) break;
						const what = this.actWhat(a);
						if (!this.actRaw(a)) break;
						this.note(e, what);
					}
					applied++;
				}
			} finally { this.replaying = false; }
			return { applied, total: journal.length, complete: applied === journal.length };
		}
		// One entry of a journal is put in as if the player had just made that input (2.0.0: a recording that is
		// watched step by step). The same as what replay() does with it, but in the open: what happens is told to
		// whoever listens, as in play. False when the entry does not fit what the table is waiting for.
		feed(e) {
			const p = this.pending();
			if (!Array.isArray(e)) return false;
			if (p.type === "prompt") {
				if (e[0] !== "p" || e[1] !== p.prompt.kind + "/" + (p.prompt.stepId || "")) return false;
				return this.answer(p.prompt, this.decodeAnswer(p.prompt, e[2]));
			}
			if (p.type !== "main" || e[0] !== "a") return false;
			const list = this.legal();
			let a = list[e[1]];
			if (!a || this.actSig(a) !== e[2]) a = list.find((x) => this.actSig(x) === e[2]);
			if (!a) return false;
			const what = this.actWhat(a);
			if (!this.actRaw(a)) return false;
			this.record(e, what);
			return true;
		}
		actRaw(a) {
			const gsm = this.gsm, br = this.bridge;
			return this.guard(() => {
				switch (a.kind) {
					case "attach_energy": return gsm.attach_energy(HUMAN, a.card, a.slot);
					case "attach_tool": return gsm.attach_tool(HUMAN, a.card, a.slot);
					case "play_basic_to_bench": return br._try_play_to_bench(HUMAN, a.card, "");
					case "evolve": {
						if (!gsm.evolve_pokemon(HUMAN, a.card, a.slot)) return false;
						br._try_start_evolve_trigger_ability_interaction(HUMAN, a.slot);
						return true;
					}
					case "play_trainer": return br._try_play_trainer_with_interaction(HUMAN, a.card);
					case "play_stadium": return br._try_play_stadium_with_interaction(HUMAN, a.card);
					case "use_stadium_effect": return br._try_use_stadium_with_interaction(HUMAN);
					case "use_ability": return br._try_use_ability_with_interaction(HUMAN, a.slot, a.abilityIndex);
					case "retreat": br._show_retreat_dialog(HUMAN); return br.has_pending_prompt();
					case "attack": return br._try_use_attack_with_interaction(HUMAN, gsm.game_state.players[HUMAN].active_pokemon, a.attackIndex);
					case "granted_attack": return br._try_use_granted_attack_with_interaction(HUMAN, a.slot || gsm.game_state.players[HUMAN].active_pokemon, a.granted);
					case "end_turn": br._on_end_turn(HUMAN); return true;
				}
				return false;
			});
		}

		guard(fn) {
			try {
				const r = fn();
				GD.flushDeferred();
				return !!r;
			} catch (e) {
				this.error = e;
				this.emit({ type: "error", error: e });
				return false;
			}
		}

		concede() {
			if (this.over) return;
			// (kept as the engine keeps its own reasons, in Chinese: say.js puts it into the language in use where it is shown)
			this.over = { winner: AI, reason: Z("你认输了") };
			this.gaveUp = true;
		}
		result() {
			if (!this.over) return null;
			return { win: this.over.winner === HUMAN, reason: this.over.reason, turns: this.gsm.game_state.turn_number };
		}
		dispose() {
			try { new C.PlayerState().clear_forced_shuffle_seed(); } catch (e) { /* ignore */ }
			try { if (this.bridge) this.bridge.$free(); } catch (e) { /* ignore */ }
			try { if (this.gsm && this.gsm.prepare_for_disposal) this.gsm.prepare_for_disposal(); } catch (e) { /* ignore */ }
			this.listeners = [];
		}
	}
	Match.HUMAN = HUMAN;
	Match.AI = AI;
	return Match;
}

return { create, VERSION, rarityRank, IMG_REPO, memoryStorage, memoryBlobs };
});
