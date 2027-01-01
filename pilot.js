// 牌桌 · the general play style — what the computer plays for every deck that has no play style of its own
// (preconstructed products, decks people build themselves). It knows no particular card: it reads the table, the
// printed attacks and the wording of trainer cards and abilities, and follows the usual order of a turn — evolve,
// attach, fetch and draw, fill the bench, bring up something that can fight — and attacks last.
// Anything it cannot make sense of from the wording it leaves alone.
// lang: off - this file reads the Chinese text of the cards (the rules engine works in Chinese whatever the language of the interface)
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGPilot = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// scores: an attack ends the turn, so everything worth doing first sits above every attack
const NEVER = -10, ATTACK = 100, DO = 205;

// ---- the wording of trainer cards and abilities (official Simplified-Chinese text)
const T = {
	endsTurn: /如果使用了，则自己的回合结束/,
	selfKO: /令这只宝可梦【昏厥】/,
	selfLeave: /这只宝可梦，?(以及放于其身上的所有卡牌，?)?(放回(自己的)?牌库|放回手牌|放于弃牌区)|将这只宝可梦放回牌库|自己场上的.{0,24}宝可梦.{0,40}放回手牌|继承所有放于其身上/,
	selfMill: /自己牌库中.{0,16}放于弃牌区/,
	gust: /对手(的)?(1只)?备战(区|宝可梦).{0,30}(与|和)(对手的)?战斗宝可梦互换/,
	switchOwn: /自己(的)?战斗(宝可梦|场上的.{0,10}宝可梦)与(自己的)?备战(宝可梦|区)|将这只宝可梦与战斗宝可梦互换|自己备战区中的.{0,24}与战斗宝可梦互换/,
	refresh: /(手牌全部|所有手牌|所有的手牌)[^。]{0,16}(放回牌库|放于弃牌区|重洗)/,
	draw: /抽取|抽出|抽到|抽\d+张/,
	search: /牌库.{0,60}(加入手牌|放于备战区|附着|进行进化)/,
	accelHand: /自己手牌中.{0,30}能量.{0,16}(附着于|附于)/,
	move: /转附于/,
	accel: /附着于|附于|各附着/,
	fromDiscard: /自己(的)?弃牌区.{0,60}(加入手牌|放回牌库|放于备战区)/,
	heal: /回复/,
	healCost: /能量，?放于弃牌区/,
	ping: /对手.{0,24}放置\d+个伤害指示物|伤害指示物.{0,14}转放于对手/,
	status: /令对手的战斗宝可梦陷入/,
	buff: /造成的伤害「\+\d+」/,
	hurts: /对手.{0,40}(放于弃牌区|放回对手的|放回牌库|放于放逐区)/,
	evolve: /进行进化|使其进化/,
	toBench: /将这张卡牌放于备战区/,
	fossil: /这张卡牌，?可以作为HP为「?\d+」?的.{0,12}【基础】宝可梦，?放于场上/,
	both: /双方/,
	anyTimes: /可以使用任意次|可使用任意次/,
	oppFirst: /^对手/,
	oppRefresh: /对手将其手牌全部放回牌库并重洗牌库。然后，?对手从牌库上方抽取(\d+)张/
};
function trainerClass(text) {
	if (T.fossil.test(text)) return "fossil";                              // an Item that lies on the Bench as a Basic Pokémon
	if (T.selfLeave.test(text) || T.selfMill.test(text)) return "never";
	if (T.gust.test(text)) return "gust";
	if (T.refresh.test(text) && !T.oppFirst.test(text)) return "refresh";
	if (T.switchOwn.test(text)) return T.draw.test(text) ? "draw" : "switch";
	if (T.evolve.test(text)) return "evolve";
	if (T.draw.test(text) && !T.search.test(text)) return "draw";
	if (T.search.test(text)) return "search";
	if (T.heal.test(text)) return T.healCost.test(text) ? "never" : "heal";
	if (T.fromDiscard.test(text)) return "recover";
	if (T.move.test(text)) return "never";
	if (T.accel.test(text)) return "accel";
	if (T.buff.test(text)) return "buff";
	if (T.status.test(text)) return T.both.test(text) ? "never" : "status";
	if (T.ping.test(text)) return "ping";
	if (T.hurts.test(text) || T.refresh.test(text)) return "hurts";
	return "never";
}
function abilityClass(text) {
	if (T.selfKO.test(text) || T.selfLeave.test(text) || T.selfMill.test(text)) return "never";
	if (T.oppRefresh.test(text)) return "oppRefresh";                      // the opponent gets a new, smaller hand
	if (T.gust.test(text)) return "gust";
	if (T.switchOwn.test(text)) return "switch";
	if (T.refresh.test(text)) return "refresh";
	if (T.accelHand.test(text)) return "accelHand";
	if (T.move.test(text)) return "move";
	if (T.draw.test(text) && !T.search.test(text)) return "draw";
	if (T.search.test(text)) return "search";
	if (T.accel.test(text)) return "accel";
	if (T.fromDiscard.test(text)) return "recover";
	if (T.heal.test(text)) return "heal";
	if (T.ping.test(text)) return "ping";
	if (T.status.test(text)) return T.both.test(text) ? "never" : "status";
	if (T.toBench.test(text)) return "bench";
	return "never";
}

// e to the power of x from additions, multiplications and divisions only. Those come out the same in every
// JavaScript engine; Math.exp may differ in its last digit from one browser to the next, and what the fifth level
// makes of a table must not: the same match is the same match everywhere.
function expo(x) {
	if (!(x < 700)) return x !== x ? 1 : 1.0142320547350045e304;
	if (x < -700) return 0;
	const LN2 = 0.6931471805599453;
	const k = Math.round(x / LN2), r = x - k * LN2;
	let term = 1, sum = 1;
	for (let i = 1; i <= 20; i++) { term = term * r / i; sum += term; }
	const f = k >= 0 ? 2 : 0.5;
	for (let i = 0, n = Math.abs(k); i < n; i++) sum *= f;
	return sum;
}

function create(GD) {
	const C = GD.C;
	const list = (v) => (v == null ? [] : Array.from(v));
	const str = (v) => (v == null ? "" : String(v));
	const isDict = (v) => !!(v && typeof v.$get === "function");
	const get = (d, k, f) => (isDict(d) ? d.$get(k, f) : f);
	const isSlot = (v) => !!(v && v.pokemon_stack);
	const isCard = (v) => !!(v && v.card_data && !v.pokemon_stack);
	const dataOf = (v) => (v == null ? null : (isSlot(v) ? v.get_card_data() : (v.card_data || null)));
	const typeOf = (d) => (d ? str(d.card_type) : "");
	const isPokemon = (d) => typeOf(d) === "Pokemon";
	const isEnergy = (d) => /Energy/.test(typeOf(d));
	const isBasicEnergy = (d) => typeOf(d) === "Basic Energy";
	const field = (p) => (p ? [p.active_pokemon].concat(list(p.bench)).filter((s) => s && s.get_top_card && s.get_top_card()) : []);
	const remaining = (slot) => Number(slot.get_remaining_hp()) || 0;
	const prizeOf = (slot) => { try { return Number(slot.get_prize_count()) || 1; } catch (e) { return 1; } };
	const textOf = (d) => str(d && (d.description || ""));

	function attacksOf(slotOrData) {
		const d = slotOrData && slotOrData.attacks ? slotOrData : dataOf(slotOrData);
		return list(d ? d.attacks : []).map(function (a) {
			const raw = str(get(a, "damage", ""));
			let n = parseInt(raw, 10) || 0;
			if (/[×xX]/.test(raw)) n *= 2;                                // "20×": worth more than its base, how much depends
			return { cost: str(get(a, "cost", "")).replace(/[^A-Z]/g, ""), damage: n, text: str(get(a, "text_zh", "") || get(a, "text", "")) };
		});
	}
	// how many energies are still missing for this cost; "*" pays for anything
	function gap(cost, units) {
		const pool = units.slice();
		let missing = 0, free = 0;
		for (const ch of cost) {
			if (ch === "C") { free++; continue; }
			let i = pool.indexOf(ch);
			if (i < 0) i = pool.indexOf("*");
			if (i >= 0) pool.splice(i, 1); else missing++;
		}
		return missing + Math.max(0, free - pool.length);
	}
	const maxDamage = (slotOrData) => attacksOf(slotOrData).reduce((m, a) => Math.max(m, a.damage), 0);

	class GeneralPilot extends C.DeckStrategyBase {
		$init() {
			super.$init();
			this.proc = null;          // the table's effect processor: what an attached energy card really provides
			this.gs = null;            // the table as last seen (for the questions that come without it)
			this.pi = -1;
			this.turn = -1;
			this.done = new Map();     // what has been chosen this turn, and how often: nothing is repeated without end
			this.evo = null;           // name -> the cards of this deck that evolve from it
			this.classes = new Map();
		}
		get_strategy_id() { return "ptz_general"; }
		get_signature_names() { return []; }

		// called by the app for the computer player that uses this style
		watch(ai) {
			const self = this;
			for (const m of ["run_single_step", "_run_send_out_step"]) {
				const f = ai[m];
				ai[m] = function (bridge, gsm) { self.see(gsm, this.player_index); return f.call(this, bridge, gsm); };
			}
			const choose = ai._choose_best_action;
			ai._choose_best_action = function (gsm) { self.see(gsm, this.player_index); return choose.call(this, gsm); };
			const run = ai._execute_action;
			ai._execute_action = function (bridge, gsm, action) {
				if (isDict(action)) { const k = self.keyOf(action); self.done.set(k, (self.done.get(k) || 0) + 1); }
				return run.call(this, bridge, gsm, action);
			};
			return this;
		}
		see(gsm, pi) {
			if (!gsm || !gsm.game_state) return;
			this.proc = gsm.effect_processor || null;
			this.gs = gsm.game_state;
			this.pi = Number(pi);
			const t = Number(gsm.game_state.turn_number);
			if (t !== this.turn) { this.turn = t; this.done.clear(); }
		}
		keyOf(a) {
			const part = (v) => (v == null ? "" : (isSlot(v) ? "s" + (v.get_top_card() ? v.get_top_card().instance_id : "") : (v.card_data ? "c" + v.instance_id : str(v))));
			return [str(get(a, "kind", "")), part(get(a, "card", null)), part(get(a, "source_slot", null)), part(get(a, "target_slot", null)), str(get(a, "ability_index", "")), str(get(a, "attack_index", ""))].join("|");
		}
		classOf(kind, text) {
			const k = kind + text;
			let c = this.classes.get(k);
			if (c === undefined) { c = kind === "a" ? abilityClass(text) : trainerClass(text); this.classes.set(k, c); }
			return c;
		}

		// ---------------------------------------------------------------- energy
		unitsOf(card) {
			const d = dataOf(card);
			if (!d) return [];
			let type = str(d.energy_provides) || "C", n = 1;
			if (this.proc) {
				try {
					n = Math.max(1, Number(this.proc.get_energy_colorless_count(card, this.gs)) || 1);
					const types = list(this.proc.get_energy_types(card, this.gs));
					type = types.length > 1 ? "*" : str(this.proc.get_energy_type(card, this.gs));
				} catch (e) { /* keep what the card says */ }
			}
			if (type === "ANY") type = "*";
			if (!type) type = "C";
			const out = [];
			for (let i = 0; i < n; i++) out.push(type);
			return out;
		}
		energyOn(slot) {
			let out = [];
			for (const c of list(slot.attached_energy)) out = out.concat(this.unitsOf(c));
			return out;
		}
		// the strongest attack this Pokémon can pay for now: its damage (10 for an attack that only has an effect), -1 for none
		ready(slot, extra) {
			const have = this.energyOn(slot).concat(extra || []);
			let best = -1;
			for (const a of attacksOf(slot)) if (gap(a.cost, have) === 0) best = Math.max(best, a.damage > 0 ? a.damage : (a.text ? 10 : 0));
			return best;
		}
		minGap(slot, extra) {
			const have = this.energyOn(slot).concat(extra || []);
			let best = 99;
			for (const a of attacksOf(slot)) best = Math.min(best, gap(a.cost, have));
			return best;
		}
		evolutionsOf(me, name) {
			if (!this.evo) {
				this.evo = new Map();
				const all = list(me.hand).concat(list(me.deck), list(me.discard_pile), list(me.prizes));
				for (const s of field(me)) for (const c of list(s.pokemon_stack)) all.push(c);
				for (const c of all) {
					const d = dataOf(c), from = d ? str(d.evolves_from) : "";
					if (!from) continue;
					if (!this.evo.has(from)) this.evo.set(from, []);
					if (this.evo.get(from).indexOf(d) < 0) this.evo.get(from).push(d);
				}
			}
			return this.evo.get(name) || [];
		}
		mainAttacker(me) {
			let best = null, top = -1;
			for (const s of field(me)) {
				const v = maxDamage(s) + (s === me.active_pokemon ? 5 : 0) + this.energyOn(s).length * 15;
				if (v > top) { top = v; best = s; }
			}
			return best;
		}

		// ---------------------------------------------------------------- what to do next
		score_action_absolute_with_plan(action, gs, pi) { return this.score_action_absolute(action, gs, pi); }
		score_action(action, context) { return this.score_action_absolute(action, get(context, "game_state", null), Number(get(context, "player_index", -1))); }
		score_action_absolute(action, gs, pi) {
			if (!gs || !(pi >= 0) || pi >= list(gs.players).length) return 0;
			const me = gs.players[pi], opp = gs.players[1 - pi];
			const kind = str(get(action, "kind", ""));
			if (kind === "end_turn") return 0;
			if ((this.done.get(this.keyOf(action)) || 0) >= 4) return NEVER;                  // enough of that for one turn
			switch (kind) {
				case "attack":
				case "granted_attack": return this.scoreAttack(action, me, opp);
				case "attach_energy": return this.scoreAttach(action, me);
				case "play_basic_to_bench": return this.scoreBench(action, me);
				case "evolve": { const d = dataOf(get(action, "card", null)); return DO + 195 + (d && str(d.stage) === "Stage 2" ? 30 : 0); }
				case "attach_tool": return this.scoreTool(action, me);
				case "play_stadium": return gs.stadium_card && Number(gs.stadium_owner_index) === pi ? NEVER : DO + 30;      // not over its own
				case "use_stadium_effect": {
					const d = dataOf(get(action, "card", null)) || dataOf(gs.stadium_card);
					if (!d) return NEVER;
					const text = textOf(d).replace(/\s+/g, "");
					const v = this.byClass(this.classOf("t", text), me, opp, null, null, text);
					return v > 0 ? v - 10 : v;
				}
				case "use_ability": return this.scoreAbility(action, me, opp);
				case "play_trainer": return this.scoreTrainer(action, me, opp);
				case "retreat": return this.scoreRetreat(action, me);
				default: return NEVER;
			}
		}
		scoreAttack(action, me, opp) {
			if (str(get(action, "kind", "")) === "granted_attack") return ATTACK + 8;     // an attack lent by a tool: this style only attaches those to use them
			const dmg = Number(get(action, "projected_damage", 0)) || 0;
			let s = ATTACK + Math.min(dmg, 330) / 10;
			if (get(action, "projected_knockout", false) && opp.active_pokemon) s += 30 + 10 * prizeOf(opp.active_pokemon);
			if (dmg <= 0) {
				const a = me.active_pokemon ? attacksOf(me.active_pokemon)[Number(get(action, "attack_index", -1))] : null;
				s = a && a.text ? ATTACK + 5 : 20;
			}
			return s;
		}
		scoreAttach(action, me) {
			const t = get(action, "target_slot", null), card = get(action, "card", null);
			if (!t || !dataOf(card) || !dataOf(t)) return NEVER;
			const add = this.unitsOf(card), have = this.energyOn(t);
			const closer = function (attacks) {
				let helps = false, completes = false;
				for (const a of attacks) {
					const before = gap(a.cost, have), after = gap(a.cost, have.concat(add));
					if (after < before) { helps = true; if (after === 0) completes = true; }
				}
				return { helps: helps, completes: completes };
			};
			const now = closer(attacksOf(t));
			if (!now.helps) {
				// nothing printed on it gets closer; what it evolves into may still want this energy
				const later = this.evolutionsOf(me, str(dataOf(t).name)).some((d) => closer(attacksOf(d)).helps);
				return later ? DO + 70 + (t === me.active_pokemon ? 5 : 0) : 30;
			}
			let s = DO + 95 + Math.min(maxDamage(t), 300) / 10 - this.minGap(t, add) * 6;
			if (t === me.active_pokemon) s += now.completes ? 80 : 25;
			else { if (now.completes) s += 30; if (t === this.mainAttacker(me)) s += 20; }
			return s;
		}
		// does what the tool says apply to this Pokémon at all?
		toolFits(text, d) {
			const tagged = (t) => list(d.is_tags).map(str).indexOf(t) >= 0 || str(d.label) === t;
			const m = /身上放有这张卡牌的「([^」]+?)的宝可梦」/.exec(text);
			if (m && str(d.name).indexOf(m[1] + "的") !== 0) return false;
			if (/这张卡牌的「古代」/.test(text) && !tagged("Ancient")) return false;
			if (/这张卡牌的「未来」/.test(text) && !tagged("Future")) return false;
			if (/这张卡牌的「太晶」/.test(text) && !(typeof d.is_tera_pokemon === "function" ? d.is_tera_pokemon() : str(d.ancient_trait) === "Tera")) return false;
			if (/这张卡牌的「宝可梦V」/.test(text) && str(d.mechanic) !== "V") return false;
			if (/这张卡牌的【基础】宝可梦/.test(text) && str(d.stage) !== "Basic") return false;
			if (/这张卡牌的【1阶进化】宝可梦/.test(text) && str(d.stage) !== "Stage 1") return false;
			if (/【撤退】所需能量为4个的宝可梦/.test(text) && Number(d.retreat_cost) !== 4) return false;
			if (/除「拥有规则的宝可梦」外/.test(text) && str(d.mechanic) !== "") return false;
			return true;
		}
		scoreTool(action, me) {
			const t = get(action, "target_slot", null), d = dataOf(get(action, "card", null));
			if (!isSlot(t) || !d || !dataOf(t)) return NEVER;
			const text = textOf(d).replace(/\s+/g, "");
			if (/回合结束时被放于弃牌区/.test(text)) {
				// a tool that lends an attack for one turn: only the two that set up the bench, and only to use them at once
				if (t !== me.active_pokemon || this.ready(t) > 10 || !this.energyOn(t).length) return NEVER;
				if (/能量涡轮选择/.test(text)) return list(me.bench).length ? DO + 20 : NEVER;
				if (/进化选择/.test(text)) return list(me.bench).some((b) => b && dataOf(b) && this.evolutionsOf(me, str(dataOf(b).name)).length) ? DO + 20 : NEVER;
				return NEVER;
			}
			if (!this.toolFits(text, dataOf(t))) return NEVER;
			if (/【撤退】所需能量/.test(text) && !/伤害/.test(text)) {
				const cost = Number(t.get_retreat_cost()) || 0;
				return cost > 0 ? DO + 35 + cost * 3 + (t === me.active_pokemon ? 25 : 0) : NEVER;
			}
			return DO + 35 + (t === this.mainAttacker(me) ? 30 : 0) + (t === me.active_pokemon ? 10 : 0);
		}
		scoreBench(action, me) {
			const d = dataOf(get(action, "card", null));
			if (!d) return NEVER;
			const count = list(me.bench).length;
			const grows = this.evolutionsOf(me, str(d.name)).length > 0;
			const useful = grows || list(d.abilities).length > 0 || str(d.mechanic) !== "" || maxDamage(d) >= 100;
			if (count >= 4 && !useful) return NEVER;                               // the last place stays free for something that matters
			return DO + 125 - 22 * count + (grows ? 15 : 0) + (list(d.abilities).length ? 10 : 0);
		}
		// can the Pokémon in front knock out something on the other bench that it cannot reach now?
		gustPays(me, opp) {
			const reach = me.active_pokemon ? this.ready(me.active_pokemon) : -1;
			if (reach <= 0 || !opp.active_pokemon) return false;
			if (remaining(opp.active_pokemon) <= reach) return false;
			return list(opp.bench).some((s) => s && s.get_top_card() && remaining(s) <= reach);
		}
		switchPays(me, incoming) {
			const active = me.active_pokemon;
			if (!active) return false;
			const mine = this.ready(active);
			if (incoming) return mine <= 0 && this.ready(incoming) > 0;
			return mine <= 0 && list(me.bench).some((s) => s && s.get_top_card() && this.ready(s) > 0);
		}
		byClass(cls, me, opp, supporter, incoming, text) {
			const hand = list(me.hand).length - (supporter == null ? 0 : 1), deck = list(me.deck).length;
			text = text || "";
			switch (cls) {
				case "gust": return this.gustPays(me, opp) ? DO + 150 : NEVER;
				case "switch": return this.switchPays(me, incoming) ? DO + 85 : NEVER;
				case "refresh": {
					// a new hand: after everything else that can be played, and only when it brings more than it costs
					let n = 4;
					const m = /抽取(\d+)张/.exec(text);
					if (/剩余奖赏卡张数相同数量/.test(text)) n = list(me.prizes).length; else if (m) n = Number(m[1]);
					return deck > 4 && hand <= 5 && hand <= n - 2 ? DO + 23 : NEVER;
				}
				case "draw": {
					if (deck <= 6) return NEVER;
					const m = /手牌变为(\d+)张/.exec(text);
					if (m && hand > Number(m[1]) - 2) return NEVER;                               // "until you have N": nothing to gain yet
					return m ? DO + 26 : (supporter ? DO + 120 : DO + 95);                       // those come last, when the hand is played out
				}
				case "search": return deck <= 2 ? NEVER : (supporter ? DO + 115 : DO + 140);
				case "evolve": return DO + 190;
				case "accelHand": return list(me.hand).some((c) => isEnergy(dataOf(c))) ? DO + 140 : NEVER;
				case "accel": return DO + 135;
				case "move": return me.active_pokemon && this.minGap(me.active_pokemon) > 0 && this.minGap(me.active_pokemon) < 99 ? DO + 90 : NEVER;
				case "recover": return list(me.discard_pile).length ? DO + 80 : NEVER;
				case "heal": return field(me).some((s) => Number(s.damage_counters) >= 30 && (s === me.active_pokemon || s === this.mainAttacker(me))) ? DO + 50 : NEVER;
				case "buff": return me.active_pokemon && this.ready(me.active_pokemon) > 0 ? DO + 31 : NEVER;
				case "status": return DO + 27;
				case "ping": return DO + 85;
				case "hurts": return DO + 31;
				case "bench": return list(me.bench).length < 4 ? DO + 95 : NEVER;
				case "oppRefresh": { const m = T.oppRefresh.exec(text); return m && list(opp.hand).length >= Number(m[1]) + 2 ? DO + 60 : NEVER; }      // only when it costs them cards
				default: return NEVER;
			}
		}
		scoreTrainer(action, me, opp) {
			const d = dataOf(get(action, "card", null));
			if (!d) return NEVER;
			const text = textOf(d).replace(/\s+/g, "");
			const cls = this.classOf("t", text);
			// a fossil: worth a place on the Bench when the deck has something that evolves from it
			if (cls === "fossil") return list(me.bench).length < 4 && this.evolutionsOf(me, str(d.name)).length > 0 ? DO + 110 : NEVER;
			return this.byClass(cls, me, opp, typeOf(d) === "Supporter", null, text);
		}
		scoreAbility(action, me, opp) {
			const src = get(action, "source_slot", null);
			const d = dataOf(src) || dataOf(get(action, "card", null));
			if (!d) return NEVER;
			const ab = list(d.abilities)[Number(get(action, "ability_index", 0)) || 0];
			const text = str(get(ab, "text_zh", "") || get(ab, "text", "")).replace(/\s+/g, "");
			const cls = this.classOf("a", text);
			let s = this.byClass(cls, me, opp, null, cls === "switch" && isSlot(src) && src !== me.active_pokemon ? src : null, text);
			if (s <= 0) return s;
			if (T.anyTimes.test(text) && cls !== "accelHand" && (this.done.get(this.keyOf(action)) || 0) >= 2) return NEVER;
			if (T.endsTurn.test(text)) {
				// it costs the attack: only on a turn without one
				if (me.active_pokemon && this.ready(me.active_pokemon) > 0) return NEVER;
				s = 60 + (s - DO) / 10;
			}
			return s;
		}
		scoreRetreat(action, me) {
			const active = me.active_pokemon, to = get(action, "bench_target", null);
			if (!active || !isSlot(to)) return NEVER;
			const mine = this.ready(active), other = this.ready(to);
			if (mine <= 0 && other >= 20) return DO + 45 + Math.min(other, 300) / 10;
			if (other >= 90 && other >= mine * 3 && Number(active.get_retreat_cost()) <= 1) return DO + 40 + Math.min(other, 300) / 10;
			return NEVER;
		}

		// ---------------------------------------------------------------- the first hand
		plan_opening_setup(player) {
			const hand = list(player.hand);
			let active = -1, top = -1e9;
			const basics = [];
			hand.forEach(function (c, i) {
				const d = dataOf(c);
				if (!isPokemon(d) || str(d.stage) !== "Basic") return;
				basics.push(i);
				const costs = attacksOf(d).map((a) => a.cost.length);
				const cheapest = costs.length ? Math.min.apply(null, costs) : 9;
				const v = Number(d.hp) / 10 + (cheapest <= 1 ? 30 : (cheapest === 2 ? 12 : 0)) + Math.min(maxDamage(d), 200) / 20 - Number(d.retreat_cost) * 4 - (costs.length ? 0 : 25);
				if (v > top) { top = v; active = i; }
			});
			return GD.dict([["active_hand_index", active], ["bench_hand_indices", basics.filter((i) => i !== active).slice(0, 5)]]);
		}

		// ---------------------------------------------------------------- what a card is worth to this player right now
		cardWorth(card, me) {
			const d = dataOf(card);
			if (!d) return 0;
			const hand = list(me.hand);
			const same = hand.filter((c) => c !== card && dataOf(c) && str(dataOf(c).name) === str(d.name)).length;
			let w;
			if (isPokemon(d)) {
				const names = field(me).map((s) => str(dataOf(s).name));
				const from = str(d.evolves_from);
				if (from && names.indexOf(from) >= 0) w = 95;
				else if (from) w = hand.some((c) => dataOf(c) && str(dataOf(c).name) === from) ? 70 : 42;
				else w = list(me.bench).length < 3 ? 80 : (this.evolutionsOf(me, str(d.name)).length ? 60 : 45);
			} else if (isEnergy(d)) {
				const inHand = hand.filter((c) => c !== card && isEnergy(dataOf(c))).length;
				const letter = isBasicEnergy(d) ? str(d.energy_provides) : "";
				const wanted = !letter || field(me).some((s) => attacksOf(s).some((a) => a.cost.indexOf(letter) >= 0 || a.cost.indexOf("C") >= 0));
				w = (inHand === 0 ? 78 : (inHand === 1 ? 55 : 28)) - (wanted ? 0 : 20) + (isBasicEnergy(d) ? 0 : 6);
			} else if (typeOf(d) === "Supporter") {
				w = hand.some((c) => c !== card && typeOf(dataOf(c)) === "Supporter") ? 36 : 68;
			} else {
				const cls = this.classOf("t", textOf(d).replace(/\s+/g, ""));
				w = cls === "never" ? 12 : (cls === "search" || cls === "draw" || cls === "evolve" ? 58 : 46);
			}
			return w - Math.min(same, 2) * 12;
		}
		whose(card, gs, pi) {
			// where a card is: h hand, d deck, x discard pile, a attached to something in play, p prizes; upper case for the other side
			for (let k = 0; k < 2; k++) {
				const p = gs.players[k === 0 ? pi : 1 - pi];
				const up = (s) => (k === 0 ? s : s.toUpperCase());
				if (list(p.hand).indexOf(card) >= 0) return up("h");
				if (list(p.discard_pile).indexOf(card) >= 0) return up("x");
				for (const s of field(p)) if (list(s.attached_energy).indexOf(card) >= 0 || list(s.attached_tools).indexOf(card) >= 0 || list(s.pokemon_stack).indexOf(card) >= 0) return up("a");
				if (list(p.deck).indexOf(card) >= 0) return up("d");
				if (list(p.prizes).indexOf(card) >= 0) return up("p");
			}
			return "";
		}
		holder(card, p) {
			for (const s of field(p)) if (list(s.attached_energy).indexOf(card) >= 0 || list(s.attached_tools).indexOf(card) >= 0) return s;
			return null;
		}
		get_search_priority(card) { return this.gs && this.pi >= 0 ? Math.round(this.cardWorth(card, this.gs.players[this.pi])) : 0; }
		get_discard_priority(card) { return this.gs && this.pi >= 0 ? Math.round(100 - this.cardWorth(card, this.gs.players[this.pi])) : 0; }
		get_discard_priority_contextual(card, gs, pi) { return gs && pi >= 0 ? Math.round(100 - this.cardWorth(card, gs.players[pi])) : this.get_discard_priority(card); }

		// ---------------------------------------------------------------- choices inside effects
		score_interaction_target(item, step, context) {
			const gs = get(context, "game_state", null) || this.gs;
			let pi = Number(get(context, "player_index", -1));
			if (!(pi >= 0)) pi = this.pi;
			if (!gs || !(pi >= 0)) return 0;
			const me = gs.players[pi], opp = gs.players[1 - pi];
			const words = str(get(step, "id", "")) + " " + str(get(step, "title", ""));
			const losing = /弃|放逐|放回|洗入|返回|discard|lost|shuffle|return/i.test(words);
			if (isSlot(item)) return this.scoreSlot(item, me, opp, words, losing);
			if (isCard(item)) {
				const at = this.whose(item, gs, pi);
				if (at === "h") return losing ? 100 - this.cardWorth(item, me) : this.cardWorth(item, me);
				if (at === "a") {
					const s = this.holder(item, me);
					const v = 40 + (s && s === me.active_pokemon ? 20 : 0) + (isBasicEnergy(dataOf(item)) ? 0 : 15) + (s && this.minGap(s) === 0 && isEnergy(dataOf(item)) ? 15 : 0);
					return losing ? 100 - v : v;
				}
				if (at === "H") { const t = typeOf(dataOf(item)); return t === "Supporter" ? 80 : (t === "Pokemon" ? 60 : 50); }
				if (at === "A") { const s = this.holder(item, opp); return 40 + (s && s === opp.active_pokemon ? 30 : 0) + (s ? Math.min(maxDamage(s), 300) / 10 : 0) + (isBasicEnergy(dataOf(item)) ? 0 : 10); }
				return this.cardWorth(item, me);                                 // from the deck, the discard pile, anywhere else: the most useful
			}
			if (isDict(item)) {                                                  // an attack to copy, and the like
				const a = isDict(get(item, "attack", null)) ? get(item, "attack", null) : item;
				return parseInt(str(get(a, "damage", "")), 10) || 0;
			}
			return 0;
		}
		scoreSlot(slot, me, opp, words, losing) {
			if (field(me).indexOf(slot) >= 0) {
				if (/伤害指示物|回复|heal/i.test(words) && !losing) return Number(slot.damage_counters) + (slot === me.active_pokemon ? 15 : 0) + Math.min(maxDamage(slot), 300) / 20;
				if (/附着|能量|接收|energy|attach/i.test(words) && !losing) {
					const g = this.minGap(slot);
					return (g > 0 && g < 99 ? 220 - g * 12 : 0) + Math.min(maxDamage(slot), 300) / 2 + (slot === me.active_pokemon ? 30 : 0);
				}
				const v = Math.max(this.ready(slot), 0) + maxDamage(slot) / 2 + this.energyOn(slot).length * 20 + remaining(slot) / 10 + (slot === me.active_pokemon ? 10 : 0);
				return losing ? 600 - v : v;
			}
			// one of theirs: what can be knocked out comes first, the more prize cards the better; otherwise the weakest
			const reach = me.active_pokemon ? Math.max(this.ready(me.active_pokemon), 0) : 0;
			const hp = remaining(slot);
			let v = 300 - hp / 2 + this.energyOn(slot).length * 12;
			if (reach > 0 && hp <= reach) v += 300 + 120 * prizeOf(slot);
			return v;
		}
		score_handoff_target(item, step, context) {
			if (!isSlot(item)) return this.score_interaction_target(item, step, context);
			const gs = get(context, "game_state", null) || this.gs;
			let pi = Number(get(context, "player_index", -1));
			if (!(pi >= 0)) pi = this.pi;
			if (!gs || !(pi >= 0)) return remaining(item) / 10;
			const me = gs.players[pi], opp = gs.players[1 - pi];
			if (field(me).indexOf(item) < 0) return this.scoreSlot(item, me, opp, "", false);
			const ready = this.ready(item);
			return (ready > 0 ? 400 + ready : 0) + this.energyOn(item).length * 30 + maxDamage(item) / 4 + remaining(item) / 10 - this.minGap(item) * 5;
		}
		predict_attacker_damage(slot) {
			const d = slot ? this.ready(slot) : -1;
			return GD.dict([["damage", Math.max(d, 0)], ["can_attack", d >= 0], ["description", "ptz_general"]]);
		}
		evaluate_board(gs, pi) {
			if (!gs || !(pi >= 0)) return 0;
			const side = (p) => field(p).reduce((sum, s) => sum + remaining(s) / 10 + this.energyOn(s).length * 8 + Math.max(this.ready(s), 0) / 5, 0) - list(p.prizes).length * 60;
			return side(gs.players[pi]) - side(gs.players[1 - pi]);
		}
		// What position() looks at: the table as numbers, seen by the player who is about to move (pi). The weight of
		// each was fitted on games the play styles played against themselves (tools/ai/evaldata.js, tools/ai/fit.py).
		features(gsm, pi) {
			const gs = gsm.game_state;
			this.see(gsm, pi);
			const side = (p) => {
				const slots = field(p), a = p.active_pokemon && p.active_pokemon.get_top_card() ? p.active_pokemon : null;
				const o = { left: list(p.prizes).length, hp: 0, n: slots.length, energy: 0, ready: a ? this.ready(a) : -1, benchReady: 0, evolved: 0, multi: 0,
					hand: list(p.hand).length, deck: list(p.deck).length, a: a, frac: a ? remaining(a) / Math.max(1, Number(a.get_max_hp()) || 1) : 0 };
				for (const s of slots) {
					o.hp += remaining(s); o.energy += this.energyOn(s).length;
					if (s !== a) o.benchReady = Math.max(o.benchReady, this.ready(s));
					const d = dataOf(s);
					if (d && str(d.stage) !== "Basic") o.evolved++;
					if (prizeOf(s) > 1) o.multi++;
				}
				return o;
			};
			// could x's Active Pokémon knock out y's with what it has attached? -> the Prize cards that would bring (0: no)
			const hits = (x, y) => {
				if (!x.a || !y.a || x.ready <= 0) return 0;
				const xd = dataOf(x.a), yd = dataOf(y.a);
				let dmg = x.ready;
				if (xd && yd && str(yd.weakness_energy) && str(yd.weakness_energy) === str(xd.energy_type)) dmg *= 2;
				if (xd && yd && str(yd.resistance_energy) && str(yd.resistance_energy) === str(xd.energy_type)) dmg -= 30;
				return dmg >= remaining(y.a) ? prizeOf(y.a) : 0;
			};
			const m = side(gs.players[pi]), o = side(gs.players[1 - pi]);
			const sq = (left) => (6 - left) * (6 - left) / 36;
			return [1,
				o.left - m.left, sq(m.left) - sq(o.left),
				(m.hp - o.hp) / 100, m.n - o.n, m.energy - o.energy,
				(Math.max(m.ready, 0) - Math.max(o.ready, 0)) / 100, (m.ready >= 0 ? 1 : 0) - (o.ready >= 0 ? 1 : 0), (Math.max(m.benchReady, 0) - Math.max(o.benchReady, 0)) / 100,
				(Math.min(m.hand, 10) - Math.min(o.hand, 10)) / 10, (Math.min(m.deck, 8) - Math.min(o.deck, 8)) / 8,
				hits(m, o), hits(o, m), m.frac - o.frac, m.evolved - o.evolved, m.multi - o.multi, (o.n <= 1 ? 1 : 0) - (m.n <= 1 ? 1 : 0)];
		}
		// How the table stands for player pi: the chance that pi wins from here, between 0 and 1 (the highest level of
		// the computer opponent compares the tables its lines of play lead to, core.js). w: the fitted weights.
		position(gsm, pi, w) {
			const gs = gsm.game_state;
			if (gs.is_game_over()) return Number(gs.winner_index) === pi ? 1 : 0;
			const mover = Number(gs.current_player_index);
			const f = this.features(gsm, mover);
			let z = 0;
			for (let i = 0; i < f.length; i++) z += (w[i] || 0) * f[i];
			const p = 1 / (1 + expo(-z));
			return mover === pi ? p : 1 - p;
		}
	}
	// Nothing in here may stop a game: a question this style cannot answer gets the plainest answer instead.
	const safe = {
		score_action_absolute: (self, a) => (str(get(a[0], "kind", "")) === "end_turn" ? 0 : NEVER),
		score_action: () => 0,
		score_interaction_target: () => 0,
		score_handoff_target: () => 0,
		get_search_priority: () => 0,
		get_discard_priority: () => 0,
		get_discard_priority_contextual: () => 0,
		evaluate_board: () => 0,
		predict_attacker_damage: () => GD.dict([["damage", 0], ["can_attack", false], ["description", ""]]),
		plan_opening_setup: (self, a) => new C.AISetupPlanner().plan_opening_setup(a[0])
	};
	const errors = [];
	for (const name of Object.keys(safe)) {
		const f = GeneralPilot.prototype[name];
		GeneralPilot.prototype[name] = function () {
			try { return f.apply(this, arguments); }
			catch (e) { if (errors.length < 20) errors.push(name + ": " + (e && e.message ? e.message : e)); return safe[name](this, arguments); }
		};
	}
	return { GeneralPilot: GeneralPilot, trainerClass: trainerClass, abilityClass: abilityClass, gap: gap, errors: errors, expo: expo };
}
return { create: create, trainerClass: trainerClass, abilityClass: abilityClass };
});
