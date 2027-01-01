// 牌桌 · card effects written for this app
// The rules engine (engine.js) is the open-source project's, translated. It implements about 1100 cards. The
// official card list has more, and the newest sets are not in it at all. tools/cards adds what can be added: a card
// whose text reads like an implemented one gets a copy of that card's effect; for the rest of the newest cards the
// effects are written here, by hand, after the printed text - each a small class in the engine's own manner
// (it extends the engine's BaseEffect and answers the hooks the engine looks for).
// Which card gets which class with which numbers is decided when the data pack is built (tools/cards/by_hand.js)
// and stored with the card ("fx"); core.js builds the objects (core.makeEffect).
// Every class is tried out on a table against the wording of its cards: tools/cards/fx_test.js.
// lang: off - these classes speak like the engine (in Chinese); what they say is put into the language in use where it is shown
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGCardFx = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// One set of classes for one engine: asked for again (a test that starts the app twice in one process), the same
// object is handed back, so that the hooks put into the engine and the effect objects made later belong together.
function create(GD, C) {
	if (C.PokemonSlot.$pzCardFx) return C.PokemonSlot.$pzCardFx;
	const list = (v) => Array.from(v || []);
	const int = (v) => GD.int(v);
	const D = (o) => GD.dict(Object.keys(o).map((k) => [k, o[k]]));
	// What these classes put on screen - the title of a choice, a label, why something cannot be done - is written
	// with S(): the sentence in Chinese with %d (a number) and %s (a name or a word) where a value goes, the way the
	// engine writes its own. say.js recognises it by that and puts it into the language in use, and
	// tools/lang/check.js finds every sentence written with S() here and sees that it has its English and Japanese
	// (data/lang/say/07-cardfx.json).
	const S = function (text) { const a = arguments; let i = 1; return String(text).replace(/%[ds]/g, function () { return String(a[i++]); }); };
	const ownerOf = (slot) => { const t = slot ? slot.get_top_card() : null; return t ? int(t.owner_index) : -1; };
	const procOf = (state) => (state ? state.shared_turn_flags.$get("_draw_effect_processor", null) : null);
	const coinOf = (state) => { const p = procOf(state); return p && p.coin_flipper ? p.coin_flipper : new C.CoinFlipper(); };
	const dataOf = (x) => (x instanceof C.PokemonSlot ? x.get_card_data() : (x ? x.card_data : null));
	const nameOf = (x) => { const d = dataOf(x); return d ? String(d.name) : ""; };
	const TYPE_ZH = { G: "草", R: "火", W: "水", L: "雷", P: "超", F: "斗", D: "恶", M: "钢", N: "龙", C: "无" };
	const STATUS_ZH = { poisoned: "中毒", burned: "灼伤", asleep: "睡眠", paralyzed: "麻痹", confused: "混乱" };

	// ---- marks left on a Pokémon ("in the next turn ...")
	// The engine keeps such things as entries of slot.effects with the turn they were made in. The ones made here
	// have types that begin with "pz_". Like the engine's own, they go when the Pokémon leaves the Active Spot.
	const mark = function (slot, type, turn, more) { slot.effects.push(D(Object.assign({ type: type, turn: turn }, more || {}))); };
	const marksOf = (slot, type) => list(slot ? slot.effects : []).filter((e) => GD.isDict(e) && String(e.$get("type", "")) === type);
	const markAt = (slot, type, turn) => marksOf(slot, type).find((e) => int(e.$get("turn", -999)) === turn) || null;
	const dropMarks = function (slot, pred) {
		const keep = list(slot.effects).filter((e) => !(GD.isDict(e) && pred(e)));
		slot.effects.length = 0;
		for (const e of keep) slot.effects.push(e);
	};

	// ---- energy
	const energyUnits = function (slot, state) {
		const p = procOf(state);
		let n = 0;
		for (const e of list(slot.attached_energy)) n += p ? int(p.get_energy_colorless_count(e, state)) : 1;
		return n;
	};
	const energyIs = function (card, type, state) {
		const cd = card ? card.card_data : null;
		if (!cd || !cd.is_energy()) return false;
		const p = procOf(state);
		if (p) return list(p.get_energy_types(card, state)).some((t) => String(t) === type || String(t) === "ANY");
		return String(cd.energy_provides) === type;
	};
	const isBasicEnergy = (card, type) => !!card && !!card.card_data && String(card.card_data.card_type) === "Basic Energy" && (!type || String(card.card_data.energy_provides) === type);
	const isSpecialEnergy = (card) => !!card && !!card.card_data && String(card.card_data.card_type) === "Special Energy";
	const typedEnergy = (slot, type, state) => list(slot.attached_energy).filter((e) => energyIs(e, type, state));

	// ---- what an attack of one side may do to a Pokémon of the other
	const effectBlocked = function (attacker, target, state) {
		const p = procOf(state);
		return !!(p && attacker && target && p.is_attack_effect_prevented_by_defender_ability(attacker, target, state));
	};
	// damage of an attack's text to a Pokémon that is not the Defending one (no Weakness, no Resistance)
	const sideDamageBlocked = function (attacker, target, state) {
		const ti = ownerOf(target), ai = ownerOf(attacker);
		if (ti < 0) return true;
		const onBench = state.players[ti].bench.indexOf(target) >= 0;
		const cd = target.get_card_data();
		if (onBench && cd && cd.is_tera_pokemon()) return true;                       // a Tera Pokémon on the Bench takes no damage from attacks
		if (ti === ai) return false;
		if (onBench && C.AbilityBenchImmune.prevents_opponent_attack_damage(target, attacker, state)) return true;
		const p = procOf(state);
		if (p && p.is_damage_prevented_by_defender_ability(attacker, target, state)) return true;
		return !!C.AbilityPreventDamageFromBasicEx.prevents_target_damage(attacker, target, state);
	};
	const sideDamage = function (attacker, target, amount, state) {
		if (!target || amount <= 0 || sideDamageBlocked(attacker, target, state)) return 0;
		target.damage_counters += Math.floor(amount / 10) * 10;
		return amount;
	};
	const applyStatus = function (fx, slot, status, state) { return !!fx._apply_special_status(slot, status, state); };
	const hpLeft = function (slot, state) { const p = procOf(state); return p ? int(p.get_effective_remaining_hp(slot, state)) : int(slot.get_remaining_hp()); };
	const maxHp = function (slot, state) { const p = procOf(state); return p ? int(p.get_effective_max_hp(slot, state)) : int(slot.get_max_hp()); };
	const stageOf = (slot) => { const cd = slot ? slot.get_card_data() : null; return cd ? String(cd.stage) : ""; };
	const isEvolved = (slot) => { const s = stageOf(slot); return s === "Stage 1" || s === "Stage 2"; };
	const isEx = (slot) => { const cd = slot ? slot.get_card_data() : null; return !!cd && String(cd.mechanic) === "ex"; };
	const printedDamage = function (slot, index) { const a = list(slot.get_attacks())[index]; const m = a ? /\d+/.exec(String(a.$get("damage", ""))) : null; return m ? Number(m[0]) : 0; };
	const attackName = function (slot, index) { const a = list(slot.get_attacks())[index]; return a ? String(a.$get("name", "")) : ""; };
	const attackIndexOf = function (card, attack) {
		if (attack && attack.$has("_override_attack_index")) return int(attack.$get("_override_attack_index", -1));
		const atks = card && card.card_data ? list(card.card_data.attacks) : [];
		return atks.indexOf(attack);
	};
	const picked = (ctx, id) => { const v = ctx && ctx.$has(id) ? ctx.$get(id, []) : []; return Array.isArray(v) ? v : []; };
	// A text that flips its coins before the player chooses flips them when the engine asks what to choose from. The
	// engine also asks that when a computer player lists what it could do: for that it gets this instead (no coin).
	const coinPreview = (n) => D({ id: "coin_flip_preview", title: S("投掷%d枚硬币", n), wait_for_coin_animation: true, preview_only: true });
	const labels = (items) => items.map((x) => nameOf(x));

	// ---- conditions an attack's text names ("if ... , this attack does N more damage" / "... this attack does nothing")
	// (a, d, st, me, opp, arg...) - a: the attacking Pokémon, d: the opponent's Active Pokémon
	const COND = {
		def_status: (a, d, st, me, opp, which) => !!d && (which ? !!GD.t(d.status_conditions.$get(which, false)) : !!d.has_any_status()),
		def_basic: (a, d) => stageOf(d) === "Basic",
		def_evolved: (a, d) => isEvolved(d),
		def_ex: (a, d) => isEx(d),
		def_not_ex: (a, d) => !isEx(d),
		def_type: (a, d, st, me, opp, type) => !!d && String(d.get_energy_type()) === type,
		def_resists: (a, d, st, me, opp, type) => { const cd = d ? d.get_card_data() : null; return !!cd && String(cd.resistance_energy) === type; },
		def_undamaged: (a, d) => !!d && d.damage_counters <= 0,
		self_tool: (a) => list(a.get_attached_tools()).length > 0,
		self_special_energy: (a) => list(a.attached_energy).some(isSpecialEnergy),
		self_energy: (a, d, st, me, opp, type, n) => typedEnergy(a, type, st).length >= Number(n || 1),
		energy_equal: (a, d, st) => !!d && energyUnits(a, st) === energyUnits(d, st),
		hand_equal: (a, d, st, me, opp) => me.hand.length === opp.hand.length,
		opp_hand_max: (a, d, st, me, opp, n) => opp.hand.length <= Number(n),
		own_discard_basic: (a, d, st, me, opp, type, n) => list(me.discard_pile).filter((c) => isBasicEnergy(c, type)).length >= Number(n),
		bench_named: (a, d, st, me, opp, names) => String(names).split(",").every((nm) => list(me.bench).some((s) => nameOf(s) === nm)),
		bench_max: (a, d, st, me, opp, n) => me.bench.length <= Number(n),
		stadium: (a, d, st) => !!st.stadium_card,
		healed: (a, d, st) => !!markAt(a, "pz_healed", int(st.turn_number)),
		entered: (a, d, st) => !!a.entered_active_from_bench_this_turn(int(st.turn_number)),
		prev_attack: (a, d, st, me, opp, name) => marksOf(a, "pz_used_attack").some((e) => int(e.$get("turn", -999)) === int(st.turn_number) - 2 && String(e.$get("name", "")) === name),
		hand_basic_energy_less: (a, d, st, me, opp, type, n) => list(me.hand).filter((c) => isBasicEnergy(c, type)).length < Number(n),
		// a Supporter with "火箭队" in its name was played from the hand this turn (the engine keeps note of that)
		rocket_supporter: (a, d, st) => int(st.shared_turn_flags.$get("rocket_supporter_played_turn:" + ownerOf(a), -1)) === int(st.turn_number)
	};
	const holds = function (spec, attacker, state) {
		const parts = String(spec).split(":");
		const f = COND[parts[0]];
		if (!f || !attacker || !state) return false;
		const pi = ownerOf(attacker);
		if (pi < 0) return false;
		const me = state.players[pi], opp = state.players[1 - pi];
		return !!f.apply(null, [attacker, opp.active_pokemon, state, me, opp].concat(parts.slice(1)));
	};
	// ---- things an attack's text counts
	const COUNT = {
		opp_prizes_taken: (a, d, st, me, opp) => Math.max(0, 6 - opp.prizes.length),
		own_evolved: (a, d, st, me) => list(me.get_all_pokemon()).filter(isEvolved).length,
		own_with_attack: (a, d, st, me, opp, name) => list(me.get_all_pokemon()).filter((s) => list(s.get_attacks()).some((x) => String(x.$get("name", "")) === name)).length,
		opp_discard_items: (a, d, st, me, opp) => list(opp.discard_pile).filter((c) => c.card_data && String(c.card_data.card_type) === "Item").length,
		opp_bench: (a, d, st, me, opp) => opp.bench.length,
		self_energy: (a, d, st) => energyUnits(a, st),
		self_energy_type: (a, d, st, me, opp, type) => typedEnergy(a, type, st).length,
		bench_counters_type: (a, d, st, me, opp, type) => list(me.bench).filter((s) => String(s.get_energy_type()) === type).reduce((n, s) => n + Math.floor(s.damage_counters / 10), 0),
		own_type: (a, d, st, me, opp, type) => list(me.get_all_pokemon()).filter((s) => String(s.get_energy_type()) === type).length,
		def_retreat: (a, d, st) => { const p = procOf(st); return d ? (p ? int(p.get_effective_retreat_cost(d, st)) : int(d.get_retreat_cost())) : 0; }
	};
	const countOf = function (spec, attacker, state) {
		const parts = String(spec).split(":");
		const f = COUNT[parts[0]];
		const pi = ownerOf(attacker);
		if (!f || pi < 0 || !state) return 0;
		const me = state.players[pi], opp = state.players[1 - pi];
		return Number(f.apply(null, [attacker, opp.active_pokemon, state, me, opp].concat(parts.slice(1)))) || 0;
	};
	// ---- which cards a text means ("a 【火】 Pokémon or a Basic 【火】 Energy card"): alternatives joined by "|"
	// any | basic_energy | energy:R (a Basic Energy of that type) | pokemon | pokemon:D | evolution | evolution:M |
	// name:<card name> | basic_hp:70 (a Basic Pokémon with at most that many HP)
	const cardIs = function (card, filter) {
		const cd = card ? card.card_data : null;
		if (!cd) return false;
		return String(filter || "any").split("|").some(function (f) {
			const p = f.split(":");
			switch (p[0]) {
				case "any": return true;
				case "basic_energy": return String(cd.card_type) === "Basic Energy";
				case "energy": return String(cd.card_type) === "Basic Energy" && String(cd.energy_provides) === p[1];
				case "any_energy": return !!cd.is_energy();
				case "pokemon": return !!cd.is_pokemon() && (!p[1] || String(cd.energy_type) === p[1]);
				case "evolution": return !!cd.is_pokemon() && !!cd.is_evolution_pokemon() && (!p[1] || String(cd.energy_type) === p[1]);
				case "name": return String(cd.name) === p[1];
				case "basic_hp": return !!cd.is_pokemon() && !!cd.is_basic_pokemon() && int(cd.hp) <= Number(p[1]);
				case "supporter": return String(cd.card_type) === "Supporter";
			}
			return false;
		});
	};

	const fx = {};

	// =================================================================== attacks: damage that depends on something
	// "If <condition>, this attack does N more damage."
	fx.PzBonus = class PzBonus extends C.BaseEffect {
		_init(amount = 0, cond = "") { super._init(); this.amount = amount; this.cond = cond; }
		get_damage_bonus(attacker, state) { return holds(this.cond, attacker, state) ? this.amount : 0; }
		get_description() { return "满足条件（" + this.cond + "）时追加造成" + this.amount + "伤害。"; }
	};
	// "If <condition>, this attack does nothing."
	fx.PzFailIf = class PzFailIf extends C.BaseEffect {
		_init(cond = "") { super._init(); this.cond = cond; }
		cancels_attack_damage(attacker, defender, attack_index, state) { return holds(this.cond, attacker, state); }
		get_description() { return "满足条件（" + this.cond + "）时这个招式失败。"; }
	};
	// "This attack does N (more) damage for each <thing>." mode "+": added to the printed damage; "x": the printed
	// number is the damage for each (so for none of them the attack does nothing); "-": that much less.
	fx.PzCount = class PzCount extends C.BaseEffect {
		_init(per = 0, what = "", mode = "+") { super._init(); this.per = per; this.what = what; this.mode = mode; }
		get_damage_bonus(attacker, state) {
			const n = countOf(this.what, attacker, state);
			if (this.mode === "x") return n > 0 ? (n - 1) * this.per : -100000;
			return (this.mode === "-" ? -1 : 1) * n * this.per;
		}
		get_description() { return "按数量（" + this.what + "）每个" + this.per + "伤害。"; }
	};
	// Coins that decide the damage: "Flip N coins. This attack does M (more) damage for each heads." and, with
	// statusAt, "If at least that many are heads, the opponent's Active Pokémon is now <status>."
	// count: a number, "tails" (flip until tails) or "own_type:D" (a coin for each of your Pokémon of that type)
	// The coins are flipped before the damage is worked out, so Weakness and Resistance apply to the whole of it.
	fx.PzFlip = class PzFlip extends C.BaseEffect {
		_init(count = 1, per = 0, mode = "x", statusAt = 0, status = "") { super._init(); this.count = count; this.per = per; this.mode = mode; this.statusAt = statusAt; this.status = status; this._heads = null; }
		_flip(attacker, state) {
			const coin = coinOf(state);
			if (this.count === "tails") return int(coin.flip_until_tails());
			const n = typeof this.count === "number" ? this.count : countOf(this.count, attacker, state);
			let heads = 0;
			for (let i = 0; i < n; i++) if (coin.flip()) heads++;
			return heads;
		}
		before_attack_damage(attacker, defender, attack_index, state) { this._heads = this._flip(attacker, state); }
		get_damage_bonus(attacker, state) {
			if (this._heads == null) return 0;                                    // a look at what the attack would do: the printed number
			if (this.mode === "x") return this._heads > 0 ? (this._heads - 1) * this.per : -100000;
			return this._heads * this.per;
		}
		execute_attack(attacker, defender, attack_index, state) {
			let heads = this._heads;
			this._heads = null;
			if (heads == null) {
				// used through another card's effect (a copied attack): the damage has been dealt without the coins
				heads = this._flip(attacker, state);
				const delta = (this.mode === "x" ? heads * this.per - printedDamage(attacker, attack_index) : heads * this.per);
				if (defender && delta) defender.damage_counters = Math.max(0, defender.damage_counters + delta);
			}
			if (this.status && this.statusAt > 0 && heads >= this.statusAt && defender && !effectBlocked(attacker, defender, state)) applyStatus(this, defender, this.status, state);
		}
		get_description() { return "抛掷硬币，每个正面" + this.per + "伤害。"; }
	};
	// "This attack's damage isn't affected by Weakness or Resistance."
	fx.PzIgnore = class PzIgnore extends C.BaseEffect {
		_init(weakness = true, resistance = true) { super._init(); this.weakness = weakness; this.resistance = resistance; }
		ignores_weakness(attacker, state, attack_index) { return this.weakness && this.applies_to_attack_index(attack_index); }
		ignores_resistance(attacker, state, attack_index = -1) { return this.resistance && this.applies_to_attack_index(attack_index); }
		get_description() { return "这个招式的伤害不计算" + (this.weakness ? "弱点" : "") + (this.weakness && this.resistance ? "、" : "") + (this.resistance ? "抗性" : "") + "。"; }
	};
	// "This attack also does N damage to each of your opponent's Benched Pokémon for each Prize card your opponent has taken."
	fx.PzBenchDamageByPrizes = class PzBenchDamageByPrizes extends C.BaseEffect {
		_init(per = 10) { super._init(); this.per = per; }
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const amount = countOf("opp_prizes_taken", attacker, state) * this.per;
			for (const s of list(state.players[1 - pi].bench)) sideDamage(attacker, s, amount, state);
		}
		get_description() { return "给对手所有备战宝可梦各造成对手已获得的奖赏卡张数×" + this.per + "伤害。"; }
	};
	// "This attack also does N damage to M of your opponent's Benched Pokémon that have damage counters on them."
	fx.PzDamagedBenchSnipe = class PzDamagedBenchSnipe extends C.BaseEffect {
		_init(count = 1, amount = 60) { super._init(); this.count = count; this.amount = amount; }
		_targets(state, pi) { return list(state.players[1 - pi].bench).filter((s) => s.damage_counters > 0); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const items = this._targets(state, int(card.owner_index));
			if (!items.length) return [];
			const n = Math.min(this.count, items.length);
			return [D({ id: "pz_damaged_bench", title: S("选择对手身上放置有伤害指示物的%d只备战宝可梦", n), items: items, labels: labels(items), min_select: n, max_select: n, allow_cancel: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const can = this._targets(state, pi);
			const chosen = picked(this.get_attack_interaction_context(), "pz_damaged_bench").filter((s) => can.indexOf(s) >= 0);
			for (const s of can) { if (chosen.length >= Math.min(this.count, can.length)) break; if (chosen.indexOf(s) < 0) chosen.push(s); }
			for (const s of chosen.slice(0, this.count)) sideDamage(attacker, s, this.amount, state);
		}
		get_description() { return "给对手身上放置有伤害指示物的" + this.count + "只备战宝可梦也造成" + this.amount + "伤害。"; }
	};
	// "This attack does N damage to 1 of your opponent's Pokémon. (Don't apply Weakness and Resistance.)"
	fx.PzSnipe = class PzSnipe extends C.BaseEffect {
		_init(amount = 0) { super._init(); this.amount = amount; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const items = list(state.players[1 - int(card.owner_index)].get_all_pokemon());
			if (!items.length) return [];
			return [D({ id: "pz_snipe", title: S("选择对手的1只宝可梦"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const all = list(state.players[1 - pi].get_all_pokemon());
			let target = picked(this.get_attack_interaction_context(), "pz_snipe").find((s) => all.indexOf(s) >= 0) || defender || all[0];
			if (!target) return;
			const p = procOf(state);
			// the opponent's Active Pokémon takes it as attack damage (what raises or lowers damage counts), the Bench plainly
			let amount = this.amount;
			if (target === state.players[1 - pi].active_pokemon && p) amount = Math.max(0, amount + int(p.get_attacker_modifier(attacker, state, target)) + int(p.get_defender_modifier(target, state, attacker)));
			sideDamage(attacker, target, amount, state);
		}
		get_description() { return "给对手的1只宝可梦造成" + this.amount + "伤害（不计算弱点、抗性）。"; }
	};
	// "If the opponent's Active Pokémon is a Basic Pokémon, it is Knocked Out."
	fx.PzKnockOutIf = class PzKnockOutIf extends C.BaseEffect {
		_init(cond = "def_basic") { super._init(); this.cond = cond; }
		execute_attack(attacker, defender, attack_index, state) {
			if (!defender || !holds(this.cond, attacker, state) || effectBlocked(attacker, defender, state)) return;
			defender.damage_counters = Math.max(defender.damage_counters, maxHp(defender, state));
		}
		get_description() { return "满足条件（" + this.cond + "）时令对手的战斗宝可梦【昏厥】。"; }
	};
	// "Discard all 【type】 Energy from this Pokémon. This attack does N damage for each card you discarded this way."
	fx.PzDiscardTypedForDamage = class PzDiscardTypedForDamage extends C.BaseEffect {
		_init(type = "L", per = 50) { super._init(); this.type = type; this.per = per; }
		get_damage_bonus(attacker, state) { const n = typedEnergy(attacker, this.type, state).length; return n > 0 ? (n - 1) * this.per : -100000; }
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			for (const e of typedEnergy(attacker, this.type, state)) {
				attacker.attached_energy.$erase(e);
				state.players[pi].discard_pile.push(e);
				this._record_attack_effect_discarded_attached_energy(attacker, e, state);
			}
		}
		get_description() { return "将这只宝可梦身上附着的【" + TYPE_ZH[this.type] + "】能量全部放于弃牌区，造成其张数×" + this.per + "伤害。"; }
	};
	// "Heal from this Pokémon the same amount of damage you did to your opponent's Active Pokémon."
	fx.PzDrain = class PzDrain extends C.BaseEffect {
		_init() { super._init(); this._before = null; }
		before_attack_damage(attacker, defender) { this._before = defender ? defender.damage_counters : null; }
		execute_attack(attacker, defender, attack_index, state) {
			const before = this._before;
			this._before = null;
			if (before == null || !defender) return;
			const dealt = Math.max(0, defender.damage_counters - before);
			if (dealt > 0) attacker.heal(dealt, state);
		}
		get_description() { return "回复这只宝可梦与给对手战斗宝可梦造成的伤害相同数值的HP。"; }
	};

	// =================================================================== attacks: what happens "during the next turn"
	// "During your next turn, this Pokémon's <attack> does N more damage." (attack "": every attack; set: the damage
	// "becomes" that number). The attack that says so leaves a mark; the gain is added where the engine sums up what
	// an attack adds to its printed damage (install() below), so it reaches whichever attack the text names.
	fx.PzNextTurnBoost = class PzNextTurnBoost extends C.BaseEffect {
		_init(amount = 0, attack = "", set = false) { super._init(); this.amount = amount; this.attack = attack; this.set = set; }
		execute_attack(attacker, defender, attack_index, state) {
			dropMarks(attacker, (e) => String(e.$get("type", "")) === "pz_next_boost" && int(e.$get("turn", -999)) === int(state.turn_number));
			mark(attacker, "pz_next_boost", int(state.turn_number), { attack: this.attack, amount: this.amount, set: this.set });
		}
		get_description() { return "在下一个自己的回合，这只宝可梦的" + (this.attack ? "「" + this.attack + "」" : "招式") + "的伤害" + (this.set ? "变为" : "+") + this.amount + "。"; }
	};
	// "During your opponent's next turn, the Defending Pokémon can't attack." The engine's own class for this leaves
	// its marker whatever protects the Defending Pokémon from effects of attacks; this one asks first.
	fx.PzDefenderAttackLock = class PzDefenderAttackLock extends C.BaseEffect {
		execute_attack(attacker, defender, attack_index, state) {
			if (!defender || effectBlocked(attacker, defender, state)) return;
			mark(defender, "defender_attack_lock", int(state.turn_number), { mode: "" });
		}
		get_description() { return "在下一个对手的回合，受到这个招式影响的宝可梦无法使用招式。"; }
	};
	// "During your opponent's next turn, prevent all damage done to this Pokémon by attacks" - if the damage is N or
	// less (max 0: any damage). With needsHeads: only if a coin comes up heads.
	fx.PzPreventDamageNextTurn = class PzPreventDamageNextTurn extends C.BaseEffect {
		_init(max = 0, needsHeads = false) { super._init(); this.max = max; this.needsHeads = needsHeads; }
		execute_attack(attacker, defender, attack_index, state) {
			if (this.needsHeads && !coinOf(state).flip()) return;
			mark(attacker, "pz_no_damage", int(state.turn_number), { max: this.max });
		}
		get_description() { return "在下一个对手的回合，这只宝可梦不会受到" + (this.max ? "「" + this.max + "」及以下的" : "") + "招式的伤害。"; }
	};
	// "Flip a coin. If tails, this attack does nothing. If heads, during your opponent's next turn, prevent all
	// damage from and effects of attacks done to this Pokémon." (one coin for both)
	fx.PzFlipFailOrProtect = class PzFlipFailOrProtect extends C.BaseEffect {
		_init() { super._init(); this._heads = null; }
		cancels_attack_damage(attacker, defender, attack_index, state) { this._heads = !!coinOf(state).flip(); return !this._heads; }
		execute_attack(attacker, defender, attack_index, state) {
			let heads = this._heads;
			this._heads = null;
			if (heads == null) heads = !!coinOf(state).flip();
			if (heads) mark(attacker, C.AttackCoinFlipPreventDamageAndEffectsNextTurn.PROTECTION_EFFECT_TYPE, int(state.turn_number));
		}
		get_description() { return "抛掷1次硬币，反面则这个招式失败；正面则在下一个对手的回合，这只宝可梦不会受到招式的伤害和效果影响。"; }
	};
	// "During your next turn, this Pokémon can't retreat."
	fx.PzSelfRetreatLock = class PzSelfRetreatLock extends C.BaseEffect {
		// the engine asks for a "retreat_lock" of the turn before: the user's next turn is the one after the opponent's
		execute_attack(attacker, defender, attack_index, state) { mark(attacker, "retreat_lock", int(state.turn_number) + 1); }
		get_description() { return "在下一个自己的回合，这只宝可梦无法撤退。"; }
	};

	// =================================================================== attacks: Special Conditions, healing
	// Several Special Conditions at once; who: "def" (the opponent's Active Pokémon), "self", "both".
	fx.PzStatuses = class PzStatuses extends C.BaseEffect {
		_init(statuses = "", who = "def") { super._init(); this.statuses = String(statuses).split(",").filter(Boolean); this.who = who; }
		execute_attack(attacker, defender, attack_index, state) {
			if (this.who !== "self" && defender && !effectBlocked(attacker, defender, state)) for (const s of this.statuses) applyStatus(this, defender, s, state);
			if (this.who !== "def" && attacker) for (const s of this.statuses) applyStatus(this, attacker, s, state);
		}
		get_description() { return "陷入" + this.statuses.map((s) => "【" + STATUS_ZH[s] + "】").join("和") + "状态。"; }
	};
	// "Flip a coin. If heads, the opponent's Active Pokémon is now A (and B). If tails, it is now C."
	fx.PzFlipStatuses = class PzFlipStatuses extends C.BaseEffect {
		_init(heads = "", tails = "") { super._init(); this.heads = String(heads).split(",").filter(Boolean); this.tails = String(tails).split(",").filter(Boolean); }
		execute_attack(attacker, defender, attack_index, state) {
			const which = coinOf(state).flip() ? this.heads : this.tails;
			if (!defender || effectBlocked(attacker, defender, state)) return;
			for (const s of which) applyStatus(this, defender, s, state);
		}
		get_description() { return "抛掷1次硬币，按正反面令对手的战斗宝可梦陷入特殊状态。"; }
	};
	// "Heal N damage from each of your (Basic) Pokémon." / from this Pokémon (who "self")
	fx.PzHeal = class PzHeal extends C.BaseEffect {
		_init(amount = 0, who = "self") { super._init(); this.amount = amount; this.who = who; }
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const slots = this.who === "self" ? [attacker] : list(state.players[pi].get_all_pokemon()).filter((s) => this.who !== "own_basic" || stageOf(s) === "Basic");
			for (const s of slots) s.heal(this.amount, state);
		}
		get_description() { return "回复" + this.amount + "HP。"; }
	};

	// =================================================================== attacks: cards from the deck, the hand, the discard pile
	// "Search your deck for up to N <cards>, reveal them, and put them into your hand. Then, shuffle your deck."
	// (max 0: any number). Also the class behind the abilities and trainer cards that say the same (see below).
	// the title of a search of the deck, from what may be taken (see cardIs) and how many (0: any number)
	const searchTitle = function (filter, max) {
		const f = String(filter || "any"), p = f.split(":");
		if (f === "basic_energy") return S("从牌库中选择最多%d张基本能量加入手牌", max);
		if (f === "any_energy") return S("从牌库中选择最多%d张能量加入手牌", max);
		if (f === "evolution") return S("从牌库中选择最多%d张进化宝可梦加入手牌", max);
		if (/^pokemon:[A-Z]$/.test(f)) return S("从牌库中选择最多%d张【%s】宝可梦加入手牌", max, TYPE_ZH[p[1]]);
		if (/^evolution:[A-Z]$/.test(f)) return S("从牌库中选择最多%d张【%s】属性的进化宝可梦加入手牌", max, TYPE_ZH[p[1]]);
		const both = /^pokemon:([A-Z])\|energy:([A-Z])$/.exec(f);
		if (both) return S("从牌库中选择合计最多%d张【%s】宝可梦和基本【%s】能量加入手牌", max, TYPE_ZH[both[1]], TYPE_ZH[both[2]]);
		if (p[0] === "name" && f.indexOf("|") < 0) return max > 0 ? S("从牌库中选择最多%d张「%s」加入手牌", max, p[1]) : S("从牌库中选择任意数量的「%s」加入手牌", p[1]);
		return S("从牌库中选择最多%d张卡牌加入手牌", max);
	};
	const searchStep = function (self, id, title, player, filter, max) {
		const items = list(player.deck).filter((c) => cardIs(c, filter));
		if (!items.length) return null;
		return self.build_full_library_search_step(id, title, player.deck, items, C.BaseEffect.VISIBLE_SCOPE_OWN_FULL_DECK, 0, max > 0 ? Math.min(max, items.length) : items.length, D({ allow_cancel: true }));
	};
	const takeSearched = function (self, ctx, id, player, filter, max, state, source, kind, shown) {
		const chosen = [];
		for (const c of picked(ctx, id)) if (c instanceof C.CardInstance && player.deck.indexOf(c) >= 0 && cardIs(c, filter) && chosen.indexOf(c) < 0 && (max <= 0 || chosen.length < max)) chosen.push(c);
		if (!chosen.length && !(ctx && ctx.$has(id))) {
			// no choice was put to anyone (the computer playing by itself): the first ones that fit
			for (const c of list(player.deck)) { if (max > 0 && chosen.length >= max) break; if (cardIs(c, filter)) chosen.push(c); }
			if (max <= 0) chosen.length = Math.min(chosen.length, 4);
		}
		if (chosen.length) {
			if (shown) self._move_public_cards_to_hand_with_log(state, int(player.player_index), chosen, source, kind, "search_to_hand", []);
			else for (const c of chosen) { player.deck.$erase(c); c.face_up = true; player.hand.push(c); }
		}
		player.shuffle_deck();
		return chosen;
	};
	fx.PzSearchToHand = class PzSearchToHand extends C.BaseEffect {
		_init(max = 1, filter = "any", shown = true) { super._init(); this.max = max; this.filter = filter; this.shown = shown; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const s = searchStep(this, "pz_search", searchTitle(this.filter, this.max), state.players[int(card.owner_index)], this.filter, this.max);
			return s ? [s] : [];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			takeSearched(this, this.get_attack_interaction_context(), "pz_search", state.players[pi], this.filter, this.max, state, attacker.get_top_card(), "attack", this.shown);
		}
		get_description() { return searchTitle(this.filter, this.max) + "，并重洗牌库。"; }
	};
	// "Search your deck for N Basic 【type】 Energy cards and attach them to <target>. Then, shuffle your deck."
	// to: "self" (this Pokémon) or "own" (1 of your Pokémon, chosen)
	fx.PzAttachFromDeck = class PzAttachFromDeck extends C.BaseEffect {
		_init(type = "", count = 1, to = "self") { super._init(); this.type = type; this.count = count; this.to = to; }
		_energy(player) { return list(player.deck).filter((c) => isBasicEnergy(c, this.type)); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const player = state.players[int(card.owner_index)];
			if (this.to !== "own" || !this._energy(player).length) return [];
			const items = list(player.get_all_pokemon());
			return [D({ id: "pz_attach_target", title: S("选择要附着能量的自己的宝可梦"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			const all = list(player.get_all_pokemon());
			const target = this.to === "own" ? (picked(this.get_attack_interaction_context(), "pz_attach_target").find((s) => all.indexOf(s) >= 0) || attacker) : attacker;
			for (const e of this._energy(player).slice(0, this.count)) { player.deck.$erase(e); e.face_up = true; target.attached_energy.push(e); }
			player.shuffle_deck();
		}
		get_description() { return "选择自己牌库中的" + this.count + "张基本" + (this.type ? "【" + TYPE_ZH[this.type] + "】" : "") + "能量附着，并重洗牌库。"; }
	};
	// "Attach N Basic 【type】 Energy cards from your <discard pile | hand> to <this Pokémon | 1 of your 【t】 Pokémon>."
	fx.PzAttachFrom = class PzAttachFrom extends C.BaseEffect {
		_init(zone = "discard", type = "", count = 1, to = "self") { super._init(); this.zone = zone; this.type = type; this.count = count; this.to = to; }
		_zone(player) { return this.zone === "hand" ? player.hand : player.discard_pile; }
		_energy(player) { return list(this._zone(player)).filter((c) => isBasicEnergy(c, this.type)); }
		_targets(player, attacker) { return this.to === "self" ? [attacker] : list(player.get_all_pokemon()).filter((s) => String(s.get_energy_type()) === this.to.split(":")[1]); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const player = state.players[int(card.owner_index)];
			const energy = this._energy(player), targets = this._targets(player, player.active_pokemon);
			if (!energy.length || !targets.length) return [];
			const steps = [];
			const distinct = new Set(energy.map((c) => String(c.card_data.name)));
			if (distinct.size > 1) steps.push(D({ id: "pz_attach_energy", title: S("选择%d张基本能量", Math.min(this.count, energy.length)), items: energy, labels: labels(energy), min_select: Math.min(this.count, energy.length), max_select: Math.min(this.count, energy.length), allow_cancel: true }));
			if (targets.length > 1) steps.push(D({ id: "pz_attach_target", title: S("选择要附着能量的自己的宝可梦"), items: targets, labels: labels(targets), min_select: 1, max_select: 1, allow_cancel: true }));
			return steps;
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			const ctx = this.get_attack_interaction_context();
			const energy = this._energy(player), targets = this._targets(player, attacker);
			if (!energy.length || !targets.length) return;
			const chosen = picked(ctx, "pz_attach_energy").filter((c) => energy.indexOf(c) >= 0);
			for (const e of energy) { if (chosen.length >= this.count) break; if (chosen.indexOf(e) < 0) chosen.push(e); }
			const target = picked(ctx, "pz_attach_target").find((s) => targets.indexOf(s) >= 0) || targets[0];
			for (const e of chosen.slice(0, this.count)) { this._zone(player).$erase(e); e.face_up = true; target.attached_energy.push(e); }
		}
		get_description() { return "选择自己" + (this.zone === "hand" ? "手牌" : "弃牌区") + "中的" + this.count + "张基本" + (this.type ? "【" + TYPE_ZH[this.type] + "】" : "") + "能量附着于宝可梦身上。"; }
	};
	// "Flip N coins. Put up to that many cards (heads) from your discard pile into your hand."
	fx.PzFlipRecover = class PzFlipRecover extends C.BaseEffect {
		_init(coins = 3) { super._init(); this.coins = coins; this._heads = null; }
		build_ucis_attack_preview_interaction_steps_spec_steps() { return [coinPreview(this.coins)]; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const player = state.players[int(card.owner_index)];
			const coin = coinOf(state);
			let heads = 0;
			for (let i = 0; i < this.coins; i++) if (coin.flip()) heads++;
			this._heads = heads;
			const items = list(player.discard_pile);
			if (!heads || !items.length) return [];
			return [D({ id: "pz_recover", title: S("投币结果：%d次正面。选择弃牌区中最多%d张卡牌加入手牌", heads, heads), items: items, labels: labels(items), min_select: 0, max_select: Math.min(heads, items.length), allow_cancel: false, wait_for_coin_animation: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			let heads = this._heads;
			this._heads = null;
			const ctx = this.get_attack_interaction_context();
			if (heads == null) { heads = 0; const coin = coinOf(state); for (let i = 0; i < this.coins; i++) if (coin.flip()) heads++; }
			let chosen = picked(ctx, "pz_recover").filter((c) => player.discard_pile.indexOf(c) >= 0).slice(0, heads);
			if (!chosen.length && !(ctx && ctx.$has("pz_recover"))) chosen = list(player.discard_pile).slice(-heads).slice(0, heads);
			if (chosen.length) this._move_discard_cards_to_hand_with_log(state, pi, chosen, attacker.get_top_card(), "attack");
		}
		get_description() { return "抛掷" + this.coins + "次硬币，选择自己弃牌区中最多与正面次数相同数量的卡牌加入手牌。"; }
	};
	// "Discard N Basic 【type】 Energy cards from your hand. If you can't, this attack does nothing."
	fx.PzDiscardFromHandOrFail = class PzDiscardFromHandOrFail extends C.BaseEffect {
		_init(type = "G", count = 2) { super._init(); this.type = type; this.count = count; }
		cancels_attack_damage(attacker, defender, attack_index, state) { return holds("hand_basic_energy_less:" + this.type + ":" + this.count, attacker, state); }
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const have = list(state.players[pi].hand).filter((c) => isBasicEnergy(c, this.type));
			if (have.length < this.count) return;
			this._discard_cards_from_hand_with_log(state, pi, have.slice(0, this.count), attacker.get_top_card(), "attack");
		}
		get_description() { return "将自己手牌中的" + this.count + "张基本【" + TYPE_ZH[this.type] + "】能量放于弃牌区，做不到则这个招式失败。"; }
	};
	// "Shuffle your hand into your deck. Then, draw a card for each card in your opponent's hand."
	fx.PzMimic = class PzMimic extends C.BaseEffect {
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			for (const c of list(player.hand)) { player.hand.$erase(c); c.face_up = false; player.deck.push(c); }
			player.shuffle_deck();
			this._draw_cards_with_log(state, pi, state.players[1 - pi].hand.length, attacker.get_top_card(), "attack");
		}
		get_description() { return "将自己的手牌全部放回牌库并重洗牌库。然后，从牌库上方抽取与对手的手牌张数相同数量的卡牌。"; }
	};
	// "Your opponent discards N cards from their hand." (they choose)
	fx.PzOppDiscards = class PzOppDiscards extends C.BaseEffect {
		_init(count = 1) { super._init(); this.count = count; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const opp = state.players[1 - int(card.owner_index)];
			const items = list(opp.hand);
			const n = Math.min(this.count, items.length);
			if (n <= 0 || items.length <= n) return [];
			return [D({ id: "pz_opp_discards", title: S("选择自己的%d张手牌放于弃牌区", n), items: items, labels: labels(items), min_select: n, max_select: n, allow_cancel: false, chooser_player_index: int(opp.player_index) })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const opp = state.players[1 - pi];
			const n = Math.min(this.count, opp.hand.length);
			if (n <= 0) return;
			const chosen = picked(this.get_attack_interaction_context(), "pz_opp_discards").filter((c) => opp.hand.indexOf(c) >= 0);
			for (const c of list(opp.hand)) { if (chosen.length >= n) break; if (chosen.indexOf(c) < 0) chosen.push(c); }
			this._discard_cards_from_hand_with_log(state, 1 - pi, chosen.slice(0, n), attacker.get_top_card(), "attack");
		}
		get_description() { return "对手选择对手自己的" + this.count + "张手牌，放于弃牌区。"; }
	};
	// "Look at your opponent's hand."
	fx.PzPeekHand = class PzPeekHand extends C.BaseEffect {
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const cards = list(state.players[1 - int(card.owner_index)].hand);
			if (!cards.length) return [];
			return [this.build_readonly_card_preview_step(S("对手的手牌"), cards)];
		}
		get_description() { return "查看对手的手牌。"; }
	};

	// =================================================================== attacks: Energy on the table
	// "Discard N <Special | 【type】 | any> Energy from your opponent's Active Pokémon." where "hand": put it into
	// their hand instead. optional: "you may".
	fx.PzRemoveDefenderEnergy = class PzRemoveDefenderEnergy extends C.BaseEffect {
		_init(count = 1, filter = "", where = "discard", optional = false) { super._init(); this.count = count; this.filter = filter; this.where = where; this.optional = optional; }
		_fits(e, state) { return this.filter === "special" ? isSpecialEnergy(e) : (this.filter ? energyIs(e, this.filter, state) : true); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const d = state.players[1 - int(card.owner_index)].active_pokemon;
			const items = d ? list(d.attached_energy).filter((e) => this._fits(e, state)) : [];
			const n = Math.min(this.count, items.length);
			if (n <= 0 || (items.length <= n && !this.optional)) return [];
			return [D({ id: "pz_defender_energy", title: this.optional ? S("选择对手战斗宝可梦身上附着的%d个能量（可以不选）", n) : S("选择对手战斗宝可梦身上附着的%d个能量", n), items: items, labels: labels(items), min_select: this.optional ? 0 : n, max_select: n, allow_cancel: this.optional })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0 || !defender || effectBlocked(attacker, defender, state)) return;
			const can = list(defender.attached_energy).filter((e) => this._fits(e, state));
			const ctx = this.get_attack_interaction_context();
			const chosen = picked(ctx, "pz_defender_energy").filter((e) => can.indexOf(e) >= 0);
			if (!(ctx && ctx.$has("pz_defender_energy"))) for (const e of can) { if (chosen.length >= this.count) break; chosen.push(e); }
			const opp = state.players[1 - pi];
			for (const e of chosen.slice(0, this.count)) {
				defender.attached_energy.$erase(e);
				if (this.where === "hand") opp.hand.push(e); else opp.discard_pile.push(e);
			}
		}
		get_description() { return "选择对手战斗宝可梦身上附着的" + this.count + "个能量，" + (this.where === "hand" ? "放回对手的手牌。" : "放于弃牌区。"); }
	};
	// "Flip N coins. Discard an Energy from your opponent's Active Pokémon for each heads."
	fx.PzFlipDiscardDefenderEnergy = class PzFlipDiscardDefenderEnergy extends C.BaseEffect {
		_init(coins = 2) { super._init(); this.coins = coins; this._heads = null; }
		_flip(state) { const coin = coinOf(state); let heads = 0; for (let i = 0; i < this.coins; i++) if (coin.flip()) heads++; return heads; }
		build_ucis_attack_preview_interaction_steps_spec_steps() { return [coinPreview(this.coins)]; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const heads = this._flip(state);
			this._heads = heads;
			const d = state.players[1 - int(card.owner_index)].active_pokemon;
			const items = d ? list(d.attached_energy) : [];
			const n = Math.min(heads, items.length);
			if (n <= 0 || items.length <= n) return [];
			return [D({ id: "pz_flip_energy", title: S("投币结果：%d次正面。选择对手战斗宝可梦身上附着的%d个能量放于弃牌区", heads, n), items: items, labels: labels(items), min_select: n, max_select: n, allow_cancel: false, wait_for_coin_animation: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			let heads = this._heads;
			this._heads = null;
			if (heads == null) heads = this._flip(state);
			if (pi < 0 || !defender || heads <= 0 || effectBlocked(attacker, defender, state)) return;
			const can = list(defender.attached_energy);
			const ctx = this.get_attack_interaction_context();
			const chosen = picked(ctx, "pz_flip_energy").filter((e) => can.indexOf(e) >= 0);
			for (const e of can) { if (chosen.length >= heads) break; if (chosen.indexOf(e) < 0) chosen.push(e); }
			const opp = state.players[1 - pi];
			for (const e of chosen.slice(0, heads)) { defender.attached_energy.$erase(e); opp.discard_pile.push(e); }
		}
		get_description() { return "抛掷" + this.coins + "次硬币，选择对手战斗宝可梦身上附着的与正面次数相同数量的能量放于弃牌区。"; }
	};
	// "Move an Energy from 1 of your opponent's Pokémon to another of their Pokémon."
	fx.PzMoveOppEnergy = class PzMoveOppEnergy extends C.BaseEffect {
		_sources(opp) { const out = []; for (const s of list(opp.get_all_pokemon())) for (const e of list(s.attached_energy)) out.push({ e: e, s: s }); return out; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const opp = state.players[1 - int(card.owner_index)];
			const slots = list(opp.get_all_pokemon()), src = this._sources(opp);
			if (slots.length < 2 || !src.length) return [];
			const step = this.build_card_assignment_step("pz_move_opp_energy", S("选择对手宝可梦身上的1个能量，转附于对手的其他宝可梦身上"), src.map((x) => x.e), src.map((x) => S("%s（%s）", nameOf(x.e), nameOf(x.s))), slots, labels(slots), 1, 1, true);
			const ex = GD.dict();
			src.forEach((x, i) => ex.$set(i, [slots.indexOf(x.s)]));
			step.$set("source_exclude_targets", ex);
			step.$set("card_groups", this.build_attached_card_groups(opp, src.map((x) => x.e)));
			return [step];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const opp = state.players[1 - pi];
			const slots = list(opp.get_all_pokemon()), src = this._sources(opp);
			if (slots.length < 2 || !src.length) return;
			let from = null, to = null;
			for (const a of picked(this.get_attack_interaction_context(), "pz_move_opp_energy")) {
				if (!GD.isDict(a)) continue;
				const e = a.$get("source", null), t = a.$get("target", null);
				const x = src.find((y) => y.e === e);
				if (x && slots.indexOf(t) >= 0 && t !== x.s) { from = x; to = t; break; }
			}
			if (!from) { from = src.find((x) => x.s === opp.active_pokemon) || src[0]; to = slots.find((s) => s !== from.s); }
			if (!from || !to || effectBlocked(attacker, from.s, state)) return;
			from.s.attached_energy.$erase(from.e);
			to.attached_energy.push(from.e);
		}
		get_description() { return "选择对手场上的宝可梦身上附着的1个能量，转附于对手的其他宝可梦身上。"; }
	};
	// "Move N Basic Energy from this Pokémon to 1 of your Benched Pokémon." / "Move any amount of 【type】 Energy from
	// your Pokémon to your other Pokémon in any way you like." (free)
	fx.PzMoveOwnEnergy = class PzMoveOwnEnergy extends C.BaseEffect {
		_init(count = 1, filter = "basic", free = false) { super._init(); this.count = count; this.filter = filter; this.free = free; }
		_fits(e, state) { return this.filter === "basic" ? isBasicEnergy(e) : energyIs(e, this.filter, state); }
		_sources(player, attacker, state) { const out = []; for (const s of (this.free ? list(player.get_all_pokemon()) : [attacker])) for (const e of list(s.attached_energy)) if (this._fits(e, state)) out.push({ e: e, s: s }); return out; }
		_targets(player) { return this.free ? list(player.get_all_pokemon()) : list(player.bench); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const player = state.players[int(card.owner_index)];
			const src = this._sources(player, player.active_pokemon, state), slots = this._targets(player);
			if (!src.length || !slots.length || (this.free && slots.length < 2)) return [];
			const n = this.free ? src.length : Math.min(this.count, src.length);
			const step = this.build_card_assignment_step("pz_move_own_energy", this.free ? S("选择要转附的能量和接收的宝可梦（可以不选）") : S("选择这只宝可梦身上的%d个基本能量，转附于备战宝可梦身上", n), src.map((x) => x.e), src.map((x) => S("%s（%s）", nameOf(x.e), nameOf(x.s))), slots, labels(slots), this.free ? 0 : n, n, this.free);
			if (this.free) {
				const ex = GD.dict();
				src.forEach((x, i) => ex.$set(i, [slots.indexOf(x.s)]));
				step.$set("source_exclude_targets", ex);
			}
			step.$set("card_groups", this.build_attached_card_groups(player, src.map((x) => x.e)));
			return [step];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			const src = this._sources(player, attacker, state), slots = this._targets(player);
			if (!src.length || !slots.length) return;
			const ctx = this.get_attack_interaction_context();
			const moves = [];
			for (const a of picked(ctx, "pz_move_own_energy")) {
				if (!GD.isDict(a)) continue;
				const x = src.find((y) => y.e === a.$get("source", null)), t = a.$get("target", null);
				if (x && slots.indexOf(t) >= 0 && t !== x.s && !moves.some((m) => m.x === x)) moves.push({ x: x, t: t });
			}
			if (!moves.length && !this.free && !(ctx && ctx.$has("pz_move_own_energy"))) for (const x of src.slice(0, this.count)) moves.push({ x: x, t: slots[0] });
			for (const m of (this.free ? moves : moves.slice(0, this.count))) { m.x.s.attached_energy.$erase(m.x.e); m.t.attached_energy.push(m.x.e); }
		}
		get_description() { return this.free ? "选择自己场上的宝可梦身上附着的任意数量的能量，以任意方式转附于自己的宝可梦身上。" : "选择这只宝可梦身上附着的" + this.count + "个基本能量，转附于备战宝可梦身上。"; }
	};

	// =================================================================== attacks: Pokémon moving about
	// "Put 1 of your Benched Pokémon and all attached cards into your hand."
	fx.PzBounceBench = class PzBounceBench extends C.BaseEffect {
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const items = list(state.players[int(card.owner_index)].bench);
			if (!items.length) return [];
			return [D({ id: "pz_bounce", title: S("选择自己的1只备战宝可梦放回手牌"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			const slot = picked(this.get_attack_interaction_context(), "pz_bounce").find((s) => player.bench.indexOf(s) >= 0) || list(player.bench)[0];
			if (!slot) return;
			for (const c of list(slot.collect_all_cards())) { c.face_up = true; player.hand.push(c); }
			slot.pokemon_stack.length = 0; slot.attached_energy.length = 0; slot.attached_tools.length = 0; slot.effects.length = 0;
			slot.clear_all_status();
			player.bench.$erase(slot);
		}
		get_description() { return "选择自己的1只备战宝可梦，将那只宝可梦以及放于其身上的全部的卡牌放回手牌。"; }
	};
	// "Move all damage counters from 1 of your Benched Pokémon to 1 of your opponent's Pokémon."
	fx.PzMoveCounters = class PzMoveCounters extends C.BaseEffect {
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const pi = int(card.owner_index);
			const from = list(state.players[pi].bench).filter((s) => s.damage_counters > 0), to = list(state.players[1 - pi].get_all_pokemon());
			if (!from.length || !to.length) return [];
			return [
				D({ id: "pz_counters_from", title: S("选择自己的1只备战宝可梦（它身上的伤害指示物全部转走）"), items: from, labels: labels(from), min_select: 1, max_select: 1, allow_cancel: true }),
				D({ id: "pz_counters_to", title: S("选择对手的1只宝可梦（伤害指示物转放到它身上）"), items: to, labels: labels(to), min_select: 1, max_select: 1, allow_cancel: true })
			];
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const fromAll = list(state.players[pi].bench).filter((s) => s.damage_counters > 0), toAll = list(state.players[1 - pi].get_all_pokemon());
			const ctx = this.get_attack_interaction_context();
			const from = picked(ctx, "pz_counters_from").find((s) => fromAll.indexOf(s) >= 0) || fromAll.slice().sort((a, b) => b.damage_counters - a.damage_counters)[0];
			const to = picked(ctx, "pz_counters_to").find((s) => toAll.indexOf(s) >= 0) || defender || toAll[0];
			if (!from || !to || effectBlocked(attacker, to, state)) return;
			to.damage_counters += from.damage_counters;
			from.damage_counters = 0;
			this._mark_attack_damage_counter_placement(to, state);
		}
		get_description() { return "选择自己的1只备战宝可梦，将其身上放置的伤害指示物全部转放于对手的1只宝可梦身上。"; }
	};
	// "Flip a coin. If heads, switch 1 of your opponent's Benched Pokémon with their Active Pokémon." (you choose)
	// needsHeads false: no coin. optional + oppChooses: "You may have your opponent switch ..." (they choose).
	fx.PzGust = class PzGust extends C.BaseEffect {
		_init(needsHeads = false, optional = false, oppChooses = false) { super._init(); this.needsHeads = needsHeads; this.optional = optional; this.oppChooses = oppChooses; }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const opp = state.players[1 - int(card.owner_index)];
			const items = list(opp.bench);
			if (!items.length || !opp.active_pokemon) return [];
			const steps = [];
			if (this.optional) steps.push(D({ id: "pz_gust_wish", title: S("要让对手更换战斗宝可梦吗？"), items: [true, false], labels: [S("是"), S("否")], min_select: 1, max_select: 1, allow_cancel: false }));
			const step = D({ id: "pz_gust", title: this.oppChooses ? S("选择1只备战宝可梦换到战斗场") : (this.needsHeads ? S("选择对手的1只备战宝可梦（硬币为正面时与战斗宝可梦互换）") : S("选择对手的1只备战宝可梦")), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: false });
			if (this.oppChooses) step.$set("chooser_player_index", int(opp.player_index));
			steps.push(step);
			return steps;
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const opp = state.players[1 - pi];
			if (!opp.active_pokemon || !opp.bench.length) return;
			const ctx = this.get_attack_interaction_context();
			if (this.optional && picked(ctx, "pz_gust_wish")[0] === false) return;
			if (this.needsHeads && !coinOf(state).flip()) return;
			if (effectBlocked(attacker, opp.active_pokemon, state)) return;
			const target = picked(ctx, "pz_gust").find((s) => opp.bench.indexOf(s) >= 0) || list(opp.bench)[0];
			this._switch_active_with_bench(state, 1 - pi, target, "attack_switch_opponent_active");
		}
		get_description() { return "将对手的战斗宝可梦与备战宝可梦互换。"; }
	};
	// "Search your deck for a card that evolves from 1 of your Pokémon and put it onto that Pokémon to evolve it.
	// Then, shuffle your deck." bench false: one card onto any of your Pokémon; bench true: one for each of your
	// Benched Pokémon.
	fx.PzEvolveFromDeck = class PzEvolveFromDeck extends C.BaseEffect {
		_init(bench = false) { super._init(); this.bench = bench; }
		_slots(player) { return this.bench ? list(player.bench) : list(player.get_all_pokemon()); }
		_fits(card, slot) {
			const cd = card ? card.card_data : null, top = slot ? slot.get_card_data() : null;
			return !!cd && !!top && !!cd.is_pokemon() && !!C.PokemonEvolutionEntryRestriction.allows(cd, "tm_evolution") && !!cd.evolves_from_matches(top);
		}
		_cards(player) { const slots = this._slots(player); return list(player.deck).filter((c) => slots.some((s) => this._fits(c, s))); }
		build_ucis_attack_interaction_steps_spec_steps(card, attack, state) {
			if (!card || !this.applies_to_attack_index(attackIndexOf(card, attack))) return [];
			const player = state.players[int(card.owner_index)];
			const items = this._cards(player);
			if (!items.length) return [];
			const can = this._slots(player).filter((s) => items.some((c) => this._fits(c, s)));
			const max = this.bench ? Math.min(items.length, can.length) : 1;
			const steps = [];
			// one card onto one Pokémon: where more than one of my Pokémon could take a card, which one is asked first
			if (!this.bench && can.length > 1) steps.push(D({ id: "pz_evolve_target", title: S("选择要进化的宝可梦"), items: can, labels: labels(can), min_select: 1, max_select: 1, allow_cancel: true }));
			steps.push(this.build_full_library_search_step("pz_evolutions", this.bench ? S("选择要放到备战宝可梦身上的进化卡（每只宝可梦1张）") : S("选择1张从自己场上的宝可梦进化而来的卡牌"), player.deck, items, C.BaseEffect.VISIBLE_SCOPE_OWN_FULL_DECK, 0, max, D({ allow_cancel: true })));
			return steps;
		}
		execute_attack(attacker, defender, attack_index, state) {
			const pi = ownerOf(attacker);
			if (pi < 0) return;
			const player = state.players[pi];
			const ctx = this.get_attack_interaction_context();
			let chosen = picked(ctx, "pz_evolutions").filter((c) => player.deck.indexOf(c) >= 0);
			if (!chosen.length && !(ctx && ctx.$has("pz_evolutions"))) chosen = this._cards(player);
			const done = new Set();
			let any = false;
			for (const c of chosen) {
				if (!this.bench && any) break;
				const want = this.bench ? null : picked(ctx, "pz_evolve_target").find((s) => this._slots(player).indexOf(s) >= 0 && this._fits(c, s));
				const slot = want || this._slots(player).find((s) => !done.has(s) && this._fits(c, s));
				if (!slot) continue;
				done.add(slot); any = true;
				player.deck.$erase(c);
				c.face_up = true;
				slot.pokemon_stack.push(c);
				slot.turn_evolved = int(state.turn_number);
				slot.mark_top_card_changed();
				slot.clear_all_status();
				dropMarks(slot, (e) => /^(attack_lock|attack_lock_all|defender_attack_lock|retreat_lock|reduce_damage_next_turn|prevent_attack_damage_and_effects|pz_)/.test(String(e.$get("type", ""))));
			}
			player.shuffle_deck();
		}
		get_description() { return "从牌库中选择从自己宝可梦进化而来的卡牌放上进化，并重洗牌库。"; }
	};

	// =================================================================== abilities that are simply there
	const isMyTurn = (slot, state) => { const pi = ownerOf(slot); return pi >= 0 && int(state.current_player_index) === pi; };
	const isActive = (slot, state) => { const pi = ownerOf(slot); return pi >= 0 && state.players[pi].active_pokemon === slot; };
	const benchSpace = (state, player) => int(C.BenchLimitHelper.get_available_bench_space(state, player));

	// "Attacks used by your Pokémon do N more damage to your opponent's Active Pokémon."
	fx.PzAbilityAttackBoost = class PzAbilityAttackBoost extends C.BaseEffect {
		_init(amount = 20) { super._init(); this.amount = amount; }
		get_attack_modifier_for_attacker(source, attacker, state, defender) {
			const pi = ownerOf(attacker);
			if (pi < 0 || ownerOf(source) !== pi) return 0;
			if (defender && defender !== state.players[1 - pi].active_pokemon) return 0;
			return this.amount;
		}
		get_description() { return "自己宝可梦所使用的招式给对手战斗宝可梦造成的伤害「+" + this.amount + "」。"; }
	};
	// "This Pokémon takes N less damage from attacks." cond "energy": only while it has Energy attached.
	fx.PzAbilityDefense = class PzAbilityDefense extends C.BaseEffect {
		_init(amount = 30, cond = "") { super._init(); this.amount = amount; this.cond = cond; }
		get_defense_modifier_for_defender(source, defender) {
			if (source !== defender) return 0;
			if (this.cond === "energy" && !list(defender.attached_energy).length) return 0;
			return -this.amount;
		}
		get_description() { return "这只宝可梦所受到的招式的伤害「-" + this.amount + "」。"; }
	};
	// "Each of your Pokémon that has 【type】 Energy attached takes N less damage from attacks of the opponent's Pokémon."
	fx.PzAbilityTeamDefense = class PzAbilityTeamDefense extends C.BaseEffect {
		_init(amount = 20, type = "M") { super._init(); this.amount = amount; this.type = type; }
		get_team_defense_modifier(source, defender, attacker, state) {
			if (!attacker || ownerOf(attacker) === ownerOf(defender) || ownerOf(source) !== ownerOf(defender)) return 0;
			return typedEnergy(defender, this.type, state).length ? -this.amount : 0;
		}
		get_description() { return "自己所有身上附着了【" + TYPE_ZH[this.type] + "】能量的宝可梦所受到的对手宝可梦的招式的伤害「-" + this.amount + "」。"; }
	};
	// "This Pokémon gets +N HP for each 【type】 Energy attached to it."
	fx.PzAbilityHpPerEnergy = class PzAbilityHpPerEnergy extends C.BaseEffect {
		_init(type = "F", per = 40) { super._init(); this.type = type; this.per = per; }
		get_hp_modifier_for_source(slot, state) { return typedEnergy(slot, this.type, state).length * this.per; }
		get_description() { return "这只宝可梦身上每附着1个【" + TYPE_ZH[this.type] + "】能量，最大HP「+" + this.per + "」。"; }
	};
	// "Each of your Pokémon gets +N HP." (it does not add up with more of the same)
	fx.PzAbilityTeamHp = class PzAbilityTeamHp extends C.BaseEffect {
		_init(amount = 40) { super._init(); this.amount = amount; }
		pz_team_hp() { return this.amount; }
		get_description() { return "自己场上所有宝可梦的最大HP各「+" + this.amount + "」。"; }
	};
	// "If this Pokémon has full HP and would be Knocked Out by damage from an attack, it is not Knocked Out and its
	// remaining HP becomes N."
	fx.PzAbilitySturdy = class PzAbilitySturdy extends C.BaseEffect {
		_init(left = 10) { super._init(); this.left = left; }
		try_prevent_attack_knockout(defender, attacker, state, previous_damage, processor) {
			if (!defender || !state || !processor || previous_damage !== 0) return false;
			const max = int(processor.get_effective_max_hp(defender, state));
			if (defender.damage_counters < max) return false;
			defender.damage_counters = Math.max(0, max - this.left);
			return true;
		}
		get_description() { return "HP全满时受到招式的伤害而【昏厥】的话，以剩余HP为「" + this.left + "」的状态留在场上。"; }
	};
	// "If this Pokémon is in the Active Spot and is damaged by an attack from your opponent's Pokémon, the Attacking
	// Pokémon is now <status>" / "put N damage counters on the Attacking Pokémon".
	fx.PzAbilityRetaliate = class PzAbilityRetaliate extends C.BaseEffect {
		_init(status = "", counters = 0) { super._init(); this.status = status; this.counters = counters; }
		on_damaged_by_attack(defender, attacker, damage, state) {
			if (!defender || !attacker || !state || damage <= 0 || !isActive(defender, state) || ownerOf(attacker) === ownerOf(defender)) return;
			if (this.status) applyStatus(this, attacker, this.status, state);
			if (this.counters > 0) attacker.damage_counters += this.counters * 10;
		}
		get_description() { return "在战斗场上受到对手宝可梦的招式的伤害时，" + (this.status ? "令使用了招式的宝可梦陷入【" + STATUS_ZH[this.status] + "】状态。" : "给使用了招式的宝可梦身上放置" + this.counters + "个伤害指示物。"); }
	};
	// "Prevent all damage from and effects of attacks from your opponent's Pokémon that have Special Energy attached."
	fx.PzAbilityShell = class PzAbilityShell extends C.BaseEffect {
		_from(attacker, defender) { return !!attacker && ownerOf(attacker) !== ownerOf(defender) && list(attacker.attached_energy).some(isSpecialEnergy); }
		prevents_damage_from(attacker, defender) { return this._from(attacker, defender); }
		prevents_effects_from(attacker, defender) { return this._from(attacker, defender); }
		get_description() { return "不会受到身上附着了特殊能量的对手宝可梦的招式的伤害和效果影响。"; }
	};
	// "As long as this Pokémon is in the Active Spot, your opponent can't play any Item cards from their hand or
	// attach any Pokémon Tools from their hand."
	fx.PzAbilityItemLock = class PzAbilityItemLock extends C.BaseEffect {
		blocks_card_from_hand(source, card, player_index, state) {
			const pi = ownerOf(source);
			if (pi < 0 || pi === int(player_index) || state.players[pi].active_pokemon !== source || !card || !card.card_data) return false;
			const type = String(card.card_data.card_type);
			return type === "Item" || type === "Tool";
		}
		get_description() { return "只要在战斗场上，对手无法从手牌使出「物品」，也无法使出「宝可梦道具」。"; }
	};
	// "If your opponent's Basic Pokémon is Knocked Out by damage from an attack this Pokémon used, take 1 more Prize card."
	fx.PzAbilityGreedy = class PzAbilityGreedy extends C.BaseEffect {
		_init(more = 1) { super._init(); this.more = more; }
		try_add_attack_knockout_extra_prize(source, attacker, knocked_out, state) {
			if (!source || source !== attacker || !knocked_out || !state || ownerOf(knocked_out) === ownerOf(attacker)) return false;
			const cd = knocked_out.get_card_data();
			if (!cd || !cd.is_basic_pokemon()) return false;
			C.CSV9CHelpers.add_extra_prize_once(knocked_out, "pz_greedy", this.more);
			return true;
		}
		get_description() { return "对手的【基础】宝可梦受到这只宝可梦所使用的招式的伤害而【昏厥】的话，多拿取" + this.more + "张奖赏卡。"; }
	};
	// "If you have <another Pokémon> in play, this Pokémon can evolve during your first turn or the turn you play it."
	fx.PzAbilityEarlyEvolve = class PzAbilityEarlyEvolve extends C.BaseEffect {
		_init(partner = "") { super._init(); this.partner = partner; }
		allows_early_evolution(slot, player_index, state) { return list(state.players[int(player_index)].get_all_pokemon()).some((s) => nameOf(s) === this.partner); }
		get_description() { return "自己场上有「" + this.partner + "」的话，这只宝可梦即使在最初的回合以及刚出场的回合也可以进行进化。"; }
	};
	// "This Pokémon can attack even during the first turn of the player who goes first."
	fx.PzAbilityFirstTurn = class PzAbilityFirstTurn extends C.BaseEffect {
		pz_first_turn_attack() { return true; }
		get_description() { return "这只宝可梦即使在先攻玩家的最初回合也可以使用招式。"; }
	};

	// =================================================================== abilities that are used
	// "Once during your turn, you may search your deck for up to N <cards>, reveal them, and put them into your hand."
	fx.PzAbilitySearch = class PzAbilitySearch extends C.BaseEffect {
		_init(max = 1, filter = "any") { super._init(); this.max = max; this.filter = filter; }
		can_use_ability(pokemon, state) { return isMyTurn(pokemon, state) && !pokemon.has_ability_used(int(state.turn_number)) && state.players[ownerOf(pokemon)].deck.length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const s = searchStep(this, "pz_search", searchTitle(this.filter, this.max), state.players[int(card.owner_index)], this.filter, this.max);
			return s ? [s] : [];
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			takeSearched(this, this.get_interaction_context(targets), "pz_search", state.players[ownerOf(pokemon)], this.filter, this.max, state, pokemon.get_top_card(), "ability", true);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在自己的回合可以使用1次。" + searchTitle(this.filter, this.max) + "，并重洗牌库。"; }
	};
	// "Once during your turn, if you discard a Basic 【type】 Energy card from your hand, the opponent's Active Pokémon is now <status>."
	fx.PzAbilityDiscardToStatus = class PzAbilityDiscardToStatus extends C.BaseEffect {
		_init(type = "R", status = "burned") { super._init(); this.type = type; this.status = status; }
		_energy(player) { return list(player.hand).filter((c) => isBasicEnergy(c, this.type)); }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number))) return false;
			const pi = ownerOf(pokemon);
			return this._energy(state.players[pi]).length > 0 && !!state.players[1 - pi].active_pokemon;
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const pi = ownerOf(pokemon);
			this._discard_cards_from_hand_with_log(state, pi, [this._energy(state.players[pi])[0]], pokemon.get_top_card(), "ability");
			applyStatus(this, state.players[1 - pi].active_pokemon, this.status, state);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在自己的回合，将自己手牌中的1张「基本【" + TYPE_ZH[this.type] + "】能量」放于弃牌区的话可以使用1次。令对手的战斗宝可梦陷入【" + STATUS_ZH[this.status] + "】状态。"; }
	};
	// "Once during your turn, if this Pokémon is in the Active Spot, you may put a Basic Pokémon with N HP or less
	// from your discard pile onto your Bench."
	fx.PzAbilityRevive = class PzAbilityRevive extends C.BaseEffect {
		_init(hp = 70, active = true) { super._init(); this.hp = hp; this.active = active; }
		_cards(player) { return list(player.discard_pile).filter((c) => cardIs(c, "basic_hp:" + this.hp)); }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number)) || (this.active && !isActive(pokemon, state))) return false;
			const player = state.players[ownerOf(pokemon)];
			return this._cards(player).length > 0 && benchSpace(state, player) > 0;
		}
		build_ucis_interaction_steps_spec_steps(card, state) {
			const items = this._cards(state.players[int(card.owner_index)]);
			if (!items.length) return [];
			return [D({ id: "pz_revive", title: S("选择弃牌区中的1张HP在「%d」及以下的基础宝可梦放于备战区", this.hp), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const player = state.players[ownerOf(pokemon)];
			const cards = this._cards(player);
			const c = picked(this.get_interaction_context(targets), "pz_revive").find((x) => cards.indexOf(x) >= 0) || cards[0];
			player.discard_pile.$erase(c);
			c.face_up = true;
			const slot = new C.PokemonSlot();
			slot.pokemon_stack.push(c);
			slot.turn_played = int(state.turn_number);
			slot.mark_entered_play();
			player.bench.push(slot);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在自己的回合可以使用1次。选择自己弃牌区中的1张HP在「" + this.hp + "」及以下的【基础】宝可梦，放于备战区。"; }
	};
	// "Once during your turn, you may attach a Basic 【type】 Energy card from your discard pile to 1 of your Benched Pokémon."
	fx.PzAbilityAttachFromDiscard = class PzAbilityAttachFromDiscard extends C.BaseEffect {
		_init(type = "L") { super._init(); this.type = type; }
		_energy(player) { return list(player.discard_pile).filter((c) => isBasicEnergy(c, this.type)); }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number))) return false;
			const player = state.players[ownerOf(pokemon)];
			return this._energy(player).length > 0 && player.bench.length > 0;
		}
		build_ucis_interaction_steps_spec_steps(card, state) {
			const items = list(state.players[int(card.owner_index)].bench);
			if (items.length < 2) return [];
			return [D({ id: "pz_attach_target", title: S("选择要附着能量的备战宝可梦"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const player = state.players[ownerOf(pokemon)];
			const target = picked(this.get_interaction_context(targets), "pz_attach_target").find((s) => player.bench.indexOf(s) >= 0) || list(player.bench)[0];
			const e = this._energy(player)[0];
			player.discard_pile.$erase(e);
			e.face_up = true;
			target.attached_energy.push(e);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在自己的回合可以使用1次。选择自己弃牌区中的1张「基本【" + TYPE_ZH[this.type] + "】能量」，附着于备战宝可梦身上。"; }
	};
	// "Once during your turn, you may look at your opponent's hand and put a Basic Pokémon with N HP or less you find
	// there onto their Bench."
	fx.PzAbilityPlaceOppBasic = class PzAbilityPlaceOppBasic extends C.BaseEffect {
		_init(hp = 70) { super._init(); this.hp = hp; }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number))) return false;
			return state.players[1 - ownerOf(pokemon)].hand.length > 0;
		}
		build_ucis_interaction_steps_spec_steps(card, state) {
			const opp = state.players[1 - int(card.owner_index)];
			const hand = list(opp.hand);
			if (!hand.length) return [];
			const fit = benchSpace(state, opp) > 0 ? hand.filter((c) => cardIs(c, "basic_hp:" + this.hp)) : [];
			const steps = [this.build_readonly_card_preview_step(S("对手的手牌"), hand)];
			if (fit.length) steps.push(D({ id: "pz_place_basic", title: S("选择其中1张HP在「%d」及以下的基础宝可梦放于对手的备战区", this.hp), items: fit, labels: labels(fit), min_select: 1, max_select: 1, allow_cancel: false }));
			return steps;
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const opp = state.players[1 - ownerOf(pokemon)];
			pokemon.mark_ability_used(int(state.turn_number));
			if (benchSpace(state, opp) <= 0) return;
			const fit = list(opp.hand).filter((c) => cardIs(c, "basic_hp:" + this.hp));
			const ctx = this.get_interaction_context(targets);
			let c = picked(ctx, "pz_place_basic").find((x) => fit.indexOf(x) >= 0) || null;
			if (!c && !(ctx && ctx.$has("pz_place_basic"))) c = fit[0] || null;
			if (!c || !opp.remove_from_hand(c)) return;
			c.face_up = true;
			const slot = new C.PokemonSlot();
			slot.pokemon_stack.push(c);
			slot.turn_played = int(state.turn_number);
			slot.mark_entered_play();
			opp.bench.push(slot);
		}
		get_description() { return "在自己的回合可以使用1次。查看对手的手牌，选择其中1张HP在「" + this.hp + "」及以下的【基础】宝可梦放于对手的备战区。"; }
	};
	// "Once during your turn, you may heal N damage from your Active Pokémon."
	fx.PzAbilityHealActive = class PzAbilityHealActive extends C.BaseEffect {
		_init(amount = 20) { super._init(); this.amount = amount; }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number))) return false;
			const a = state.players[ownerOf(pokemon)].active_pokemon;
			return !!a && a.damage_counters > 0;
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			state.players[ownerOf(pokemon)].active_pokemon.heal(this.amount, state);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在自己的回合可以使用1次。回复自己的战斗宝可梦「" + this.amount + "」HP。"; }
	};
	// "As often as you like during your turn, you may attach a Basic 【type】 Energy card from your hand to 1 of your Pokémon."
	// (the engine's class for the 【水】 one, asked about another type)
	fx.PzAbilityAttachFromHand = class PzAbilityAttachFromHand extends C.AbilityAttachBasicWaterEnergyFromHand {
		_init(type = "R") { super._init(); this.type = type; }
		_is_basic_water_energy(card) { return isBasicEnergy(card, this.type); }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const steps = super.build_ucis_interaction_steps_spec_steps(card, state);
			if (steps.length) steps[0].$set("title", S("选择1张手牌中的基本%s能量", TYPE_ZH[this.type]));
			return steps;
		}
		get_description() { return "在自己的回合可以使用任意次。选择自己手牌中的1张「基本【" + TYPE_ZH[this.type] + "】能量」，附着于自己的宝可梦身上。"; }
	};
	// "Once during your turn, you may switch your Active Pokémon with 1 of your Benched Pokémon. If you do, your
	// opponent switches their Active Pokémon with 1 of their Benched Pokémon."
	fx.PzAbilitySwitchBoth = class PzAbilitySwitchBoth extends C.BaseEffect {
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state) || pokemon.has_ability_used(int(state.turn_number))) return false;
			const player = state.players[ownerOf(pokemon)];
			return !!player.active_pokemon && player.bench.length > 0;
		}
		build_ucis_interaction_steps_spec_steps(card, state) {
			const pi = int(card.owner_index);
			const mine = list(state.players[pi].bench), theirs = list(state.players[1 - pi].bench);
			const steps = [];
			if (mine.length) steps.push(D({ id: "pz_switch_own", title: S("选择自己的1只备战宝可梦换到战斗场"), items: mine, labels: labels(mine), min_select: 1, max_select: 1, allow_cancel: true }));
			if (theirs.length > 1 && state.players[1 - pi].active_pokemon) steps.push(D({ id: "pz_switch_opp", title: S("选择1只备战宝可梦换到战斗场"), items: theirs, labels: labels(theirs), min_select: 1, max_select: 1, allow_cancel: false, chooser_player_index: 1 - pi }));
			return steps;
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const pi = ownerOf(pokemon);
			const me = state.players[pi], opp = state.players[1 - pi];
			const ctx = this.get_interaction_context(targets);
			const mine = picked(ctx, "pz_switch_own").find((s) => me.bench.indexOf(s) >= 0) || list(me.bench)[0];
			pokemon.mark_ability_used(int(state.turn_number));
			if (!this._switch_active_with_bench(state, pi, mine, "ability_switch")) return;
			if (opp.active_pokemon && opp.bench.length) {
				const theirs = picked(ctx, "pz_switch_opp").find((s) => opp.bench.indexOf(s) >= 0) || list(opp.bench)[0];
				this._switch_active_with_bench(state, 1 - pi, theirs, "ability_switch");
			}
		}
		get_description() { return "在自己的回合可以使用1次。将自己的战斗宝可梦与备战宝可梦互换。然后，对手将其战斗宝可梦与备战宝可梦互换。"; }
	};
	// "Once during your turn, if this Pokémon is in the Active Spot, you may have your opponent shuffle their hand
	// into their deck and draw N cards."
	fx.PzAbilityOppShuffleDraw = class PzAbilityOppShuffleDraw extends C.BaseEffect {
		_init(draw = 3) { super._init(); this.draw = draw; }
		can_use_ability(pokemon, state) { return isMyTurn(pokemon, state) && isActive(pokemon, state) && !pokemon.has_ability_used(int(state.turn_number)); }
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const oi = 1 - ownerOf(pokemon), opp = state.players[oi];
			for (const c of list(opp.hand)) { opp.hand.$erase(c); c.face_up = false; opp.deck.push(c); }
			opp.shuffle_deck();
			this._draw_cards_with_log(state, oi, this.draw, pokemon.get_top_card(), "ability");
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在战斗场上的话，在自己的回合可以使用1次。对手将其手牌全部放回牌库并重洗牌库。然后，对手从牌库上方抽取" + this.draw + "张卡牌。"; }
	};
	// "Once during your turn, if this Pokémon is in the Active Spot, you may devolve 1 of your opponent's evolved
	// Pokémon by putting the highest Stage Evolution card on it into their hand."
	fx.PzAbilityDevolve = class PzAbilityDevolve extends C.BaseEffect {
		_slots(opp) { return list(opp.get_all_pokemon()).filter((s) => s.pokemon_stack.length > 1); }
		can_use_ability(pokemon, state) { return isMyTurn(pokemon, state) && isActive(pokemon, state) && !pokemon.has_ability_used(int(state.turn_number)) && this._slots(state.players[1 - ownerOf(pokemon)]).length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const items = this._slots(state.players[1 - int(card.owner_index)]);
			if (!items.length) return [];
			return [D({ id: "pz_devolve", title: S("选择对手的1只已经进化的宝可梦，使其退化"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const opp = state.players[1 - ownerOf(pokemon)];
			const slots = this._slots(opp);
			const slot = picked(this.get_interaction_context(targets), "pz_devolve").find((s) => slots.indexOf(s) >= 0) || slots[0];
			const top = slot.pokemon_stack.pop();
			slot.mark_top_card_changed();
			top.face_up = true;
			opp.hand.push(top);
			pokemon.mark_ability_used(int(state.turn_number));
		}
		get_description() { return "在战斗场上的话，在自己的回合可以使用1次。选择对手1只已经进化的宝可梦，移除其身上的1张「进化卡」使其退化，放回对手的手牌。"; }
	};

	// =================================================================== trainer cards
	// (Supporter) "Heal N damage from each of your Pokémon."
	fx.PzHealOwn = class PzHealOwn extends C.BaseEffect {
		_init(amount = 40) { super._init(); this.amount = amount; }
		can_execute(card, state) { return list(state.players[int(card.owner_index)].get_all_pokemon()).some((s) => s.damage_counters > 0); }
		execute(card, targets, state) { for (const s of list(state.players[int(card.owner_index)].get_all_pokemon())) s.heal(this.amount, state); }
		get_description() { return "回复自己所有宝可梦的HP各「" + this.amount + "」。"; }
	};
	// (Supporter) "Move up to N Energy from your Benched Pokémon to your Active Pokémon."
	fx.PzEnergyToActive = class PzEnergyToActive extends C.BaseEffect {
		_init(max = 2) { super._init(); this.max = max; }
		_sources(player) { const out = []; for (const s of list(player.bench)) for (const e of list(s.attached_energy)) out.push({ e: e, s: s }); return out; }
		can_execute(card, state) { const p = state.players[int(card.owner_index)]; return !!p.active_pokemon && this._sources(p).length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const player = state.players[int(card.owner_index)];
			const src = this._sources(player);
			if (!src.length) return [];
			const n = Math.min(this.max, src.length);
			return [D({ id: "pz_energy_to_active", title: S("选择备战宝可梦身上附着的最多%d个能量，转附于战斗宝可梦身上", n), items: src.map((x) => x.e), labels: src.map((x) => S("%s（%s）", nameOf(x.e), nameOf(x.s))), card_groups: this.build_attached_card_groups(player, src.map((x) => x.e)), min_select: 1, max_select: n, allow_cancel: true })];
		}
		execute(card, targets, state) {
			const player = state.players[int(card.owner_index)];
			const src = this._sources(player);
			if (!player.active_pokemon || !src.length) return;
			const ctx = this.get_interaction_context(targets);
			let chosen = picked(ctx, "pz_energy_to_active").map((e) => src.find((x) => x.e === e)).filter(Boolean);
			if (!chosen.length && !(ctx && ctx.$has("pz_energy_to_active"))) chosen = src.slice(0, this.max);
			for (const x of chosen.slice(0, this.max)) { x.s.attached_energy.$erase(x.e); player.active_pokemon.attached_energy.push(x.e); }
		}
		get_description() { return "选择自己备战宝可梦身上附着的最多" + this.max + "个能量，转附于战斗宝可梦身上。"; }
	};
	// (Supporter) "Search your deck for an Evolution Pokémon and an Energy card, reveal them, and put them into your hand."
	fx.PzSearchPair = class PzSearchPair extends C.BaseEffect {
		_init(first = "evolution", second = "any_energy") { super._init(); this.first = first; this.second = second; }
		can_execute(card, state) { return state.players[int(card.owner_index)].deck.length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const player = state.players[int(card.owner_index)];
			const steps = [];
			const s1 = searchStep(this, "pz_search_a", searchTitle(this.first, 1), player, this.first, 1);
			const s2 = searchStep(this, "pz_search_b", searchTitle(this.second, 1), player, this.second, 1);
			if (s1) steps.push(s1);
			if (s2) steps.push(s2);
			return steps;
		}
		execute(card, targets, state) {
			const player = state.players[int(card.owner_index)];
			const ctx = this.get_interaction_context(targets);
			const take = [];
			for (const [id, filter] of [["pz_search_a", this.first], ["pz_search_b", this.second]]) {
				let c = picked(ctx, id).find((x) => x instanceof C.CardInstance && player.deck.indexOf(x) >= 0 && cardIs(x, filter) && take.indexOf(x) < 0) || null;
				if (!c && !(ctx && ctx.$has(id))) c = list(player.deck).find((x) => cardIs(x, filter) && take.indexOf(x) < 0) || null;
				if (c) take.push(c);
			}
			if (take.length) this._move_public_cards_to_hand_with_log(state, int(player.player_index), take, card, "trainer", "search_to_hand", []);
			player.shuffle_deck();
		}
		get_description() { return "选择自己牌库中的两种卡牌各1张，在给对手看过之后加入手牌。并重洗牌库。"; }
	};
	// (Supporter) "Each player shuffles their hand into their deck. Then, flip a coin. If heads, you draw A cards and
	// your opponent draws B. If tails, you draw B and your opponent draws A."
	fx.PzHarlequin = class PzHarlequin extends C.BaseEffect {
		_init(more = 5, fewer = 3) { super._init(); this.more = more; this.fewer = fewer; }
		execute(card, targets, state) {
			const pi = int(card.owner_index);
			for (const p of [state.players[pi], state.players[1 - pi]]) {
				for (const c of list(p.hand)) { if (c === card) continue; p.hand.$erase(c); c.face_up = false; p.deck.push(c); }
				p.shuffle_deck();
			}
			const heads = !!coinOf(state).flip();
			this._draw_cards_with_log(state, pi, heads ? this.more : this.fewer, card, "trainer");
			this._draw_cards_with_log(state, 1 - pi, heads ? this.fewer : this.more, card, "trainer");
		}
		get_description() { return "双方玩家各将手牌全部放回牌库并重洗牌库。然后抛掷1次硬币，正面则自己抽" + this.more + "张、对手抽" + this.fewer + "张，反面则相反。"; }
	};
	// (Item) "Discard up to N Pokémon Tools from Pokémon in play (yours or your opponent's)."
	fx.PzToolScrapper = class PzToolScrapper extends C.BaseEffect {
		_init(max = 2) { super._init(); this.max = max; }
		_tools(state) { const out = []; for (const p of list(state.players)) for (const s of list(p.get_all_pokemon())) for (const t of list(s.get_attached_tools())) out.push({ t: t, s: s, p: p }); return out; }
		can_execute(card, state) { return this._tools(state).length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const all = this._tools(state);
			if (!all.length) return [];
			return [D({ id: "pz_tools", title: S("选择场上最多%d张宝可梦道具放于弃牌区", Math.min(this.max, all.length)), items: all.map((x) => x.t), labels: all.map((x) => S("%s（%s）", nameOf(x.t), nameOf(x.s))), min_select: 1, max_select: Math.min(this.max, all.length), allow_cancel: true })];
		}
		execute(card, targets, state) {
			const all = this._tools(state);
			const ctx = this.get_interaction_context(targets);
			let chosen = picked(ctx, "pz_tools").map((t) => all.find((x) => x.t === t)).filter(Boolean);
			if (!chosen.length && !(ctx && ctx.$has("pz_tools"))) chosen = all.filter((x) => int(x.p.player_index) !== int(card.owner_index)).slice(0, this.max);
			for (const x of chosen.slice(0, this.max)) { x.s.remove_attached_tool(x.t); x.p.discard_pile.push(x.t); }
		}
		get_description() { return "选择放于双方场上宝可梦身上的最多" + this.max + "张「宝可梦道具」，放于弃牌区。"; }
	};
	// (Item) "Flip N coins. If all of them are heads, search your deck for a Basic Energy card and attach it to 1 of
	// your Pokémon. Then, shuffle your deck."
	fx.PzEnergyCoin = class PzEnergyCoin extends C.BaseEffect {
		_init(coins = 2) { super._init(); this.coins = coins; this._all = null; }
		build_ucis_preview_interaction_steps_spec_steps() { return [coinPreview(this.coins)]; }
		can_execute(card, state) { const p = state.players[int(card.owner_index)]; return p.deck.length > 0 && list(p.get_all_pokemon()).length > 0; }
		build_ucis_interaction_steps_spec_steps(card, state) {
			const player = state.players[int(card.owner_index)];
			const coin = coinOf(state);
			let all = true;
			for (let i = 0; i < this.coins; i++) if (!coin.flip()) all = false;
			this._all = all;
			const energy = all ? list(player.deck).filter((c) => isBasicEnergy(c)) : [];
			if (!energy.length) return [D({ id: "pz_coin_result", title: all ? S("投币结果：全部正面\n牌库中没有基本能量") : S("投币结果：没有全部正面，没有效果"), items: [true], labels: [S("继续")], min_select: 1, max_select: 1, allow_cancel: false, wait_for_coin_animation: true, ucis_context_name: "ACTIVATE", ucis_option_type_name: "YES" })];
			const search = this.build_full_library_search_step("pz_coin_energy", S("投币结果：全部正面，选择1张基本能量"), player.deck, energy, C.BaseEffect.VISIBLE_SCOPE_OWN_FULL_DECK, 1, 1, D({ allow_cancel: false }));
			search.$set("wait_for_coin_animation", true);
			const slots = list(player.get_all_pokemon());
			return [search, D({ id: "pz_coin_target", title: S("选择要附着能量的自己的宝可梦"), items: slots, labels: labels(slots), min_select: 1, max_select: 1, allow_cancel: false })];
		}
		execute(card, targets, state) {
			const player = state.players[int(card.owner_index)];
			let all = this._all;
			this._all = null;
			if (all == null) { all = true; const coin = coinOf(state); for (let i = 0; i < this.coins; i++) if (!coin.flip()) all = false; }
			if (!all) return;
			const ctx = this.get_interaction_context(targets);
			const energy = list(player.deck).filter((c) => isBasicEnergy(c));
			const slots = list(player.get_all_pokemon());
			const e = picked(ctx, "pz_coin_energy").find((c) => energy.indexOf(c) >= 0) || energy[0];
			const target = picked(ctx, "pz_coin_target").find((s) => slots.indexOf(s) >= 0) || player.active_pokemon || slots[0];
			if (e && target) { player.deck.$erase(e); e.face_up = true; target.attached_energy.push(e); }
			player.shuffle_deck();
		}
		get_description() { return "抛掷" + this.coins + "次硬币，如果全部为正面，则选择自己牌库中的1张基本能量，附着于自己的宝可梦身上。并重洗牌库。"; }
	};
	// (Pokémon Tool) "Attacks used by the Pokémon this card is attached to (unless it has a Rule Box) do N more damage
	// to your opponent's Active Pokémon ex." - the engine's class for the same without the bracket.
	fx.PzBraveBangle = class PzBraveBangle extends C.EffectToolConditionalDamage {
		_init(bonus = 30) { super._init(bonus, "ex"); }
		is_active(attacker_slot, state, defender = null) {
			const cd = attacker_slot ? attacker_slot.get_card_data() : null;
			if (!cd || cd.is_rule_box_pokemon()) return false;
			return super.is_active(attacker_slot, state, defender);
		}
		get_description() { return "身上放有这张卡牌的宝可梦（除「拥有规则的宝可梦」外）的招式给对手战斗场上的「宝可梦【ex】」造成的伤害「+" + this.damage_bonus + "」。"; }
	};
	// (Pokémon Tool) "If the <owner>'s Pokémon this card is attached to is in the Active Spot and is damaged by an
	// attack from your opponent's Pokémon, the Attacking Pokémon is now <status>."
	fx.PzToolRetaliate = class PzToolRetaliate extends C.BaseEffect {
		_init(owner = "", status = "asleep") { super._init(); this.owner = owner; this.status = status; }
		on_damaged_by_attack(defender, attacker, damage, state) {
			if (!defender || !attacker || !state || damage <= 0 || !isActive(defender, state) || ownerOf(attacker) === ownerOf(defender)) return;
			if (this.owner && nameOf(defender).indexOf(this.owner) !== 0) return;
			applyStatus(this, attacker, this.status, state);
		}
		get_description() { return "身上放有这张卡牌的「" + this.owner + "宝可梦」在战斗场上受到对手宝可梦的招式的伤害时，令使用了招式的宝可梦陷入【" + STATUS_ZH[this.status] + "】状态。"; }
	};
	// (Stadium) "The Retreat Cost of each <name> in play is N less."
	fx.PzStadiumNamedRetreat = class PzStadiumNamedRetreat extends C.EffectStadiumRetreatModifier {
		_init(modifier = -1, name = "") { super._init(modifier, "named"); this.pokemon_name = name; }
		matches_pokemon(slot) { return nameOf(slot) === this.pokemon_name; }
		get_description() { return "双方所有「" + this.pokemon_name + "」的【撤退】所需能量，各减少" + (-this.retreat_modifier) + "个。"; }
	};

	// =================================================================== Special Energy
	const slotOfEnergy = function (energy, state) {
		if (!energy || !state) return null;
		for (const p of list(state.players)) for (const s of list(p.get_all_pokemon())) if (s && s.attached_energy.indexOf(energy) >= 0) return s;
		return null;
	};
	// "Provides 1 【无】 Energy. While attached to a Basic Pokémon, provides 1 Energy of every type instead."
	fx.PzPrismEnergy = class PzPrismEnergy extends C.BaseEffect {
		get_energy_type_for(energy, state) { return stageOf(slotOfEnergy(energy, state)) === "Basic" ? "ANY" : "C"; }
		get_description() { return "被视作1个【无】能量；附着于【基础】宝可梦身上的话，被视作1个全部的属性的能量。"; }
	};
	// "Provides 1 【无】 Energy; while attached to an Evolution Pokémon, 3 【无】 Energy instead. Discard this card
	// at the end of the turn of the player it belongs to."
	fx.PzIgnitionEnergy = class PzIgnitionEnergy extends C.BaseEffect {
		_init(count = 3) { super._init(); this.count = count; }
		get_energy_count_for(energy, state) { return isEvolved(slotOfEnergy(energy, state)) ? this.count : 1; }
		pz_discards_at_end_of_turn() { return true; }
		get_description() { return "回合结束时放于弃牌区。被视作1个【无】能量；附着于进化宝可梦身上的话，被视作" + this.count + "个【无】能量。"; }
	};

	// =================================================================== fossils: an Item card that sits on the Bench as a Pokémon
	// "Play this card as if it were a 60-HP Basic 【无】 Pokémon. It can't be affected by any Special Conditions and
	// can't retreat. During your turn, you may discard this card from play."
	// The card is an Item wherever it is - hand, deck, discard pile, Prize cards. Only while it lies on the table
	// as a Pokémon does it show the engine another face: a Basic Pokémon of the same name (see install() below).
	const fossilFaces = new Map();          // effect id of the Item -> { item: CardData, pokemon: CardData }
	const FOSSIL_ABILITY = S("放于弃牌区");
	// guard: what the card's second paragraph gives the Pokémon. "effects": it is not affected by effects of attacks
	// used by the opponent's Pokémon. "bench": on the Bench it takes no damage from attacks of the opponent's Pokémon.
	const fossilFace = function (item, hp, guard) {
		const key = String(item.effect_id);
		if (fossilFaces.has(key)) return fossilFaces.get(key).pokemon;
		const face = C.CardData.from_dict(item.to_dict());
		face.card_type = "Pokemon"; face.stage = "Basic"; face.hp = hp; face.energy_type = "C"; face.retreat_cost = 0;
		face.weakness_energy = ""; face.weakness_value = ""; face.resistance_energy = ""; face.resistance_value = "";
		face.evolves_from = ""; face.mechanic = "";
		face.attacks.length = 0;
		face.abilities.length = 0;
		face.abilities.push(D({ name: FOSSIL_ABILITY, text: S("在自己的回合，可以将在场上的这张卡牌放于弃牌区。") }));
		face.effect_id = key + ":pokemon";
		face.pz_fossil = key;
		face.pz_guard = String(guard || "");
		fossilFaces.set(key, { item: item, pokemon: face });
		return face;
	};
	const inPlay = function (state, card) {
		for (const p of list(state.players)) for (const s of list(p.get_all_pokemon())) if (s && s.pokemon_stack.indexOf(card) >= 0) return true;
		return false;
	};
	// gives a fossil card its two faces for as long as it belongs to this game state
	const bindFossil = function (card, state) {
		const data = card.card_data;
		const key = data ? String(data.pz_fossil || data.effect_id) : "";
		const faces = fossilFaces.get(key);
		if (!faces) return false;
		Object.defineProperty(card, "card_data", { configurable: true, enumerable: true,
			get: function () { return inPlay(state, card) ? faces.pokemon : faces.item; },
			set: function () { /* its faces are fixed */ } });
		return true;
	};
	const bindFossils = function (state) {
		if (!fossilFaces.size || !state) return;
		const bind = (c) => { if (c && c.card_data && fossilFaces.has(String(c.card_data.pz_fossil || c.card_data.effect_id))) bindFossil(c, state); };
		for (const p of list(state.players)) {
			for (const zone of [p.deck, p.hand, p.prizes, p.discard_pile, p.lost_zone]) for (const c of list(zone)) bind(c);
			for (const s of list(p.get_all_pokemon())) if (s) for (const c of list(s.pokemon_stack)) bind(c);
		}
	};
	fx.PzFossil = class PzFossil extends C.BaseEffect {
		_init(hp = 60, guard = "") { super._init(); this.hp = hp; this.guard = guard; }
		can_execute(card, state) { return benchSpace(state, state.players[int(card.owner_index)]) > 0; }
		get_unusable_reason() { return S("备战区已经满了，不能再放置这张卡牌。"); }
		execute(card, targets, state) {
			const player = state.players[int(card.owner_index)];
			fossilFace(card.card_data, this.hp, this.guard);
			player.hand.$erase(card);
			card.face_up = true;
			const slot = new C.PokemonSlot();
			slot.pokemon_stack.push(card);
			slot.turn_played = int(state.turn_number);
			slot.mark_entered_play();
			slot.mark_entered_bench_from_hand(int(state.turn_number));
			player.bench.push(slot);
			if (!bindFossil(card, state)) throw new Error("a fossil without its faces");
		}
		get_description() { return "这张卡牌可以作为HP为" + this.hp + "的【无】属性的【基础】宝可梦放于场上。"; }
	};
	// what the card is while it lies there as a Pokémon
	const guardOf = (slot) => { const cd = slot ? slot.get_card_data() : null; return cd && cd.pz_fossil ? String(cd.pz_guard || "") : ""; };
	const fossilShielded = function (target, attacker, state) {
		if (guardOf(target) !== "bench" || !attacker) return false;
		const ti = ownerOf(target);
		return ti >= 0 && ownerOf(attacker) !== ti && state.players[ti].bench.indexOf(target) >= 0;
	};
	fx.PzFossilBody = class PzFossilBody extends C.BaseEffect {
		prevents_effects_from(attacker, defender, state) { return guardOf(defender) === "effects" && !!attacker && ownerOf(attacker) !== ownerOf(defender); }
		prevents_damage_from(attacker, defender, state) { return fossilShielded(defender, attacker, state); }
		can_use_ability(pokemon, state) {
			if (!isMyTurn(pokemon, state)) return false;
			const player = state.players[ownerOf(pokemon)];
			return player.active_pokemon !== pokemon || player.bench.length > 0;
		}
		build_ucis_interaction_steps_spec_steps(card, state) {
			const player = state.players[int(card.owner_index)];
			if (!player.active_pokemon || player.active_pokemon.get_top_card() !== card || player.bench.length < 2) return [];
			const items = list(player.bench);
			return [D({ id: "pz_fossil_next", title: S("选择1只备战宝可梦换到战斗场"), items: items, labels: labels(items), min_select: 1, max_select: 1, allow_cancel: true })];
		}
		execute_ability(pokemon, ability_index, targets, state) {
			if (!this.can_use_ability(pokemon, state)) return;
			const pi = ownerOf(pokemon), player = state.players[pi];
			const cards = list(pokemon.collect_all_cards());
			if (player.active_pokemon === pokemon) {
				const next = picked(this.get_interaction_context(targets), "pz_fossil_next").find((s) => player.bench.indexOf(s) >= 0) || list(player.bench)[0];
				if (!this._remove_active_and_promote(state, pi, pokemon, next, "fossil_discarded")) return;
			} else player.bench.$erase(pokemon);
			pokemon.pokemon_stack.length = 0; pokemon.attached_energy.length = 0; pokemon.attached_tools.length = 0; pokemon.effects.length = 0;
			for (const c of cards) { c.face_up = true; player.discard_pile.push(c); }
		}
		get_description() { return "不会陷入特殊状态，也无法撤退。在自己的回合可以将在场上的这张卡牌放于弃牌区。"; }
	};

	// =================================================================== what the engine has to be told
	// A few of the texts above cannot be done from inside an effect object: the engine has no hook there. These
	// wrappers add the hook. Each leaves the engine's own answer alone unless one of the cards above is involved,
	// so a match without them plays exactly as before.
	const watch = { healed: new Set(), used: new Set() };      // effect ids of cards whose text asks whether they were healed / which attack they used
	// told once for every card of the pack, before any table exists (core.js): spec = ["class name", [arguments]]
	const note = function (effectId, spec) {
		if (!spec || spec[0] !== "PzBonus") return;
		const cond = String((spec[1] || [])[1] || "");
		if (/^healed/.test(cond)) watch.healed.add(String(effectId));
		if (/^prev_attack/.test(cond)) watch.used.add(String(effectId));
	};
	let installed = false;
	const install = function () {
		if (installed) return;
		installed = true;
		const eidOf = (slot) => { const cd = slot ? slot.get_card_data() : null; return cd ? String(cd.effect_id) : ""; };
		// "if this Pokémon was healed during this turn"
		const heal = C.PokemonSlot.prototype.heal;
		C.PokemonSlot.prototype.heal = function (amount, state = null) {
			const healed = heal.call(this, amount, state);
			if (healed > 0 && state && watch.healed.has(eidOf(this))) {
				dropMarks(this, (e) => String(e.$get("type", "")) === "pz_healed");
				mark(this, "pz_healed", int(state.turn_number));
			}
			return healed;
		};
		// what an attack did to its user ends when that Pokémon leaves the Active Spot
		const leave = C.PokemonSlot.prototype.clear_on_leave_active;
		C.PokemonSlot.prototype.clear_on_leave_active = function () {
			leave.call(this);
			if (list(this.effects).some((e) => GD.isDict(e) && /^pz_(next_boost|no_damage)$/.test(String(e.$get("type", ""))))) dropMarks(this, (e) => /^pz_(next_boost|no_damage)$/.test(String(e.$get("type", ""))));
		};
		// "if this Pokémon used <attack> during your last turn"
		const useAttack = C.GameStateMachine.prototype.use_attack;
		C.GameStateMachine.prototype.use_attack = function (player_index, attack_index, targets = []) {
			const st = this.game_state;
			const attacker = st && st.players[player_index] ? st.players[player_index].active_pokemon : null;
			const watched = attacker && watch.used.has(eidOf(attacker));
			const name = watched ? attackName(attacker, attack_index) : "";
			const turn = st ? int(st.turn_number) : 0;
			const ok = useAttack.call(this, player_index, attack_index, targets);
			if (ok && watched && attacker.get_top_card()) {
				dropMarks(attacker, (e) => String(e.$get("type", "")) === "pz_used_attack" && int(e.$get("turn", -999)) < turn);
				mark(attacker, "pz_used_attack", turn, { name: name });
			}
			return ok;
		};
		// "during your opponent's next turn, prevent all damage done to this Pokémon by attacks (if it is N or less)"
		const prevented = C.EffectProcessor.prototype.is_damage_prevented_by_defender_ability;
		C.EffectProcessor.prototype.is_damage_prevented_by_defender_ability = function (attacker, defender, state) {
			if (defender && state) { const m = markAt(defender, "pz_no_damage", int(state.turn_number) - 1); if (m && int(m.$get("max", 0)) === 0) return true; }
			return prevented.call(this, attacker, defender, state);
		};
		const damage = C.GameStateMachine.prototype._calculate_attack_damage;
		C.GameStateMachine.prototype._calculate_attack_damage = function (attacker, defender, attack, attack_index = 0, targets = []) {
			const d = damage.call(this, attacker, defender, attack, attack_index, targets);
			if (d > 0 && defender) {
				const m = markAt(defender, "pz_no_damage", int(this.game_state.turn_number) - 1);
				if (m && int(m.$get("max", 0)) > 0 && d <= int(m.$get("max", 0)) && !this.effect_processor.attack_ignores_defender_effects(attacker, attack_index, this.game_state, targets)) return 0;
			}
			return d;
		};
		// "each of your Pokémon gets +N HP" (once, however many Pokémon say so)
		const hp = C.EffectProcessor.prototype.get_hp_modifier;
		C.EffectProcessor.prototype.get_hp_modifier = function (slot, state = null) {
			let total = hp.call(this, slot, state);
			if (state && slot) {
				const pi = ownerOf(slot);
				let best = 0;
				if (pi >= 0) for (const s of list(state.players[pi].get_all_pokemon())) {
					if (!s || !s.get_card_data() || this.is_ability_disabled(s, state)) continue;
					const e = this.get_effect(s.get_card_data().effect_id);
					if (e && typeof e.pz_team_hp === "function") best = Math.max(best, int(e.pz_team_hp()));
				}
				total += best;
			}
			return total;
		};
		// "this Pokémon can attack even during the first turn of the player who goes first"
		const reason = C.RuleValidator.prototype.get_attack_unusable_reason;
		C.RuleValidator.prototype.get_attack_unusable_reason = function (state, player_index, attack_index, effect_processor = null) {
			const before = this.$pzAsk;
			this.$pzAsk = { state: state, pi: player_index, ep: effect_processor };
			try { return reason.call(this, state, player_index, attack_index, effect_processor); } finally { this.$pzAsk = before; }
		};
		const firstTurn = C.RuleValidator.prototype._allows_first_player_attack_on_first_turn;
		C.RuleValidator.prototype._allows_first_player_attack_on_first_turn = function (attack) {
			if (firstTurn.call(this, attack)) return true;
			const ask = this.$pzAsk;
			if (!ask || !ask.state || !ask.ep) return false;
			const active = ask.state.players[ask.pi] ? ask.state.players[ask.pi].active_pokemon : null;
			if (!active || !active.get_card_data() || ask.ep.is_ability_disabled(active, ask.state)) return false;
			const e = ask.ep.get_effect(active.get_card_data().effect_id);
			return !!e && typeof e.pz_first_turn_attack === "function" && !!e.pz_first_turn_attack();
		};
		// a fossil on the table cannot retreat
		const retreat = C.RuleValidator.prototype.get_retreat_unusable_reason;
		C.RuleValidator.prototype.get_retreat_unusable_reason = function (state, player_index, effect_processor = null) {
			const why = retreat.call(this, state, player_index, effect_processor);
			if (why !== "") return why;
			const active = state && state.players[player_index] ? state.players[player_index].active_pokemon : null;
			const cd = active ? active.get_card_data() : null;
			return cd && cd.pz_fossil ? S("这张卡牌无法撤退。") : "";
		};
		// "discard this card at the end of your turn" on an Energy card (the engine does this for Pokémon Tools only)
		const expire = C.GameStateMachine.prototype._discard_expired_tools;
		C.GameStateMachine.prototype._discard_expired_tools = function () {
			const st = this.game_state, ep = this.effect_processor;
			const player = st.players[int(st.current_player_index)];
			if (player) for (const s of list(player.get_all_pokemon())) {
				if (!s) continue;
				for (const e of list(s.attached_energy)) {
					if (!isSpecialEnergy(e)) continue;
					const effect = ep.get_effect(e.card_data.effect_id);
					if (effect && typeof effect.pz_discards_at_end_of_turn === "function" && effect.pz_discards_at_end_of_turn()) { s.attached_energy.$erase(e); player.discard_pile.push(e); }
				}
			}
			return expire.call(this);
		};
		// "during your next turn, this Pokémon's <attack> does N more damage" / "... does N damage"
		const bonus = C.EffectProcessor.prototype.get_attack_damage_modifier;
		C.EffectProcessor.prototype.get_attack_damage_modifier = function (attacker, defender, attack, state, targets = [], attack_index_override = -999999) {
			let total = bonus.call(this, attacker, defender, attack, state, targets, attack_index_override);
			const m = attacker && state ? markAt(attacker, "pz_next_boost", int(state.turn_number) - 2) : null;
			if (m && attack) {
				const want = String(m.$get("attack", ""));
				if (!want || String(attack.$get("name", "")) === want) {
					const printed = /\d+/.exec(String(attack.$get("damage", "")));
					total += m.$get("set", false) ? int(m.$get("amount", 0)) - (printed ? Number(printed[0]) : 0) : int(m.$get("amount", 0));
				}
			}
			return total;
		};
		// a fossil: what its card says is the card's rule, whatever happens to Abilities - it cannot get a Special
		// Condition, and its owner may discard it. Its second paragraph is an Ability and goes by the engine's rules for those.
		const status = C.EffectProcessor.prototype.prevents_special_status;
		C.EffectProcessor.prototype.prevents_special_status = function (slot, state, status_name = "") {
			const cd = slot ? slot.get_card_data() : null;
			if (cd && cd.pz_fossil) return true;
			return status.call(this, slot, state, status_name);
		};
		const canUse = C.EffectProcessor.prototype.can_use_ability;
		C.EffectProcessor.prototype.can_use_ability = function (pokemon, state, ability_index = 0) {
			const cd = pokemon && pokemon.get_top_card() ? pokemon.get_card_data() : null;
			if (cd && cd.pz_fossil) {
				if (int(ability_index) !== 0) return false;
				const e = this.get_effect(cd.effect_id);
				if (!e || typeof e.can_use_ability !== "function") return false;
				state.shared_turn_flags.$set("_draw_effect_processor", this);
				return !!e.can_use_ability(pokemon, state);
			}
			return canUse.call(this, pokemon, state, ability_index);
		};
		// "as long as this Pokémon is on your Bench, prevent all damage done to it by attacks from your opponent's Pokémon"
		const benchSafe = C.AbilityBenchImmune.prevents_opponent_attack_damage;
		C.AbilityBenchImmune.prevents_opponent_attack_damage = function (target, attacker, state) {
			if (state && fossilShielded(target, attacker, state)) { const p = procOf(state); if (!p || !p.is_ability_disabled(target, state)) return true; }
			return benchSafe.call(this, target, attacker, state);
		};
		// "Prevent all effects of attacks from your opponent's Pokémon done to this Pokémon" on a card written here
		// (the shell of a fossil's Pokémon, a fossil itself): the classes written here ask before they do anything to
		// the Defending Pokémon, and so do many of the engine's; some of the engine's do not. For those, a Special
		// Condition or a mark ("cannot attack", "cannot retreat" ...) that the attack left on such a Pokémon is taken
		// off again. Nothing changes for any other Pokémon.
		const attackFx = C.EffectProcessor.prototype.execute_attack_effect;
		C.EffectProcessor.prototype.execute_attack_effect = function (attacker, attack_index, defender, state, targets = []) {
			let before = null;
			const cd = defender && defender.get_top_card() ? defender.get_card_data() : null;
			if (cd && attacker && state && !this.is_ability_disabled(defender, state)) {
				const e = this.get_effect(cd.effect_id);
				if ((e instanceof fx.PzAbilityShell || e instanceof fx.PzFossilBody) && e.prevents_effects_from(attacker, defender, state)) before = { marks: new Set(list(defender.effects)), status: defender.status_conditions.$duplicate(true) };
			}
			const out = attackFx.call(this, attacker, attack_index, defender, state, targets);
			if (before && defender.get_top_card()) {
				for (const m of list(defender.effects)) if (!before.marks.has(m)) defender.effects.$erase(m);
				defender.status_conditions = before.status;
			}
			return out;
		};
		// fossils: a fossil card gets its two faces when it is played (PzFossil.execute); the cards of a copy of the
		// table that is made to look ahead are new cards, and get theirs here
		const clone = C.GameStateCloner.prototype.clone_gsm;
		C.GameStateCloner.prototype.clone_gsm = function (original) {
			const copy = clone.call(this, original);
			if (copy) bindFossils(copy.game_state);
			return copy;
		};
		const register = C.EffectRegistry.register_pokemon_card;
		C.EffectRegistry.register_pokemon_card = function (processor, card) {
			if (card && card.pz_fossil) { processor.register_effect(String(card.effect_id), new fx.PzFossilBody()); return; }
			return register.call(this, processor, card);
		};
	};
	// the Pokémon face of a fossil card has to exist before a game with that card begins
	const prepareFossil = function (itemData, hp, guard) { return fossilFace(itemData, hp, guard); };

	const api = { classes: fx, install: install, note: note, prepareFossil: prepareFossil, bindFossils: bindFossils, FOSSIL_ABILITY: FOSSIL_ABILITY, util: { list, int, D, ownerOf, procOf, coinOf, nameOf, mark, marksOf, markAt, dropMarks, energyUnits, energyIs, isBasicEnergy, isSpecialEnergy, typedEnergy, effectBlocked, sideDamage, applyStatus, hpLeft, maxHp, stageOf, isEvolved, isEx, holds, countOf, cardIs, picked, labels, searchStep, takeSearched, attackIndexOf, attackName, TYPE_ZH, STATUS_ZH } };
	C.PokemonSlot.$pzCardFx = api;
	return api;
}
return { create: create };
});
