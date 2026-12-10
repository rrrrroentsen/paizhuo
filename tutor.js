// 牌桌 · tutor — the beginner's tutorial ("新手教学") and the rules at a glance ("规则速查").
//
// The tutorial is one fixed match: two of the Battle Academy decks, a fixed deal (seed) and the easiest opponent.
// For the opening and the player's first two turns a coach leads: it explains, lights up the one thing to tap and
// lets nothing else through. The inputs of that part were recorded once (tools/tutor) and are listed below together
// with a fingerprint of the table before each of them; while the coach leads it checks the table against them, and
// if they ever disagree it stops leading and only offers hints. After the guided part the player finishes the match
// alone, with a "coach" button that says what can be done this turn. The match is not written to the records.
//
// The first half of this file is plain data and functions (they run in Node, where tools/test/tutor.js checks them
// against the rules engine); install() at the end is the part that touches the page.
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGTutor = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// 对战学院 皮卡丘ex (the player) against 对战学院 新叶喵ex, the player goes first, opponent level white.
// Between these two decks no weakness or resistance ever applies, which keeps the first numbers simple.
const MATCH = { playerDeck: 9900010, aiDeck: 9900009, seed: 725, first: "me", level: 1 };

function hash32(str) {
	let h = 0x811c9dc5;
	for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
	return ("0000000" + (h >>> 0).toString(16)).slice(-8);
}
// what the table looks like to the player, as one line of text (Match.snapshot() in, the same text in every engine)
function fingerprintText(s) {
	const slot = function (v) { return v ? v.top.uid + "/" + v.damage + "/" + v.energies.map(function (e) { return e.uid; }).join("+") + "/" + v.stack.length + "/" + v.status.join("") + "/" + v.tools.length : "-"; };
	const parts = [s.turn, s.current, s.phase, s.first];
	for (const p of s.players) parts.push(p.deckCount, p.handCount, p.prizeCount, p.discard.length, slot(p.active), p.bench.map(slot).join(","));
	parts.push(s.players[0].hand.map(function (c) { return c.uid + "#" + c.id; }).sort().join(","));
	parts.push(s.stadium ? s.stadium.uid : "");
	return parts.join("|");
}
function fingerprint(s) { return hash32(fingerprintText(s)); }

// ------------------------------------------------------------------ the guided part
// Written by tools/tutor/play.js --embed from tools/tutor/lesson.json: [fingerprint of the table before the input,
// the input as Match records it]. Do not edit by hand; run the tool again when the engine or the cards change.
// <recorded>
const RECORDED = [
	["eda723c9", ["p", "setup_active/", 0]],
	["573fdb98", ["p", "setup_bench/", [0]]],
	["24890164", ["a", 5, "attach_energy|42|A|||"]],
	["1592c2b2", ["a", 0, "play_trainer|22||||"]],
	["1592c2b2", ["p", "effect_interaction/look_top_cards", [0]]],
	["82cca6b5", ["a", 0, "play_basic_to_bench|13||||"]],
	["e7849191", ["a", 1, "end_turn|||||"]],
	["1fa1fc28", ["a", 7, "evolve|14|B0|||"]],
	["b3e16206", ["a", 5, "attach_energy|51|B0|||"]],
	["515f3670", ["a", 0, "play_trainer|38||||"]],
	["d17b6c14", ["a", 3, "retreat||A|||"]],
	["d17b6c14", ["p", "retreat_bench/", 0]],
	["d8004079", ["a", 3, "attack||A||0|"]],
	["90110d97", ["p", "take_prize/", 0]]
];
// </recorded>

// What the coach says. One entry per recorded input, in the same order:
//   pages: read one by one before the input is asked for. { t: text, at: what to light up (a name from SPOTS in
//          install(), or "card:<name>" for a card in the hand), pos: "top" where the text goes when nothing is lit }
//   why:   shown above the instruction while the player makes the input (the instruction itself, "tap this, then
//          that", is worked out from the table)
//   free:  true when any answer will do (the last input: which prize card to take)
// *word* is shown in bold.
const STEPS = [
	{ title: "开局准备", pages: [
		{ t: "欢迎来到*新手教学*！这一局我带着你打：每一步都告诉你点哪里、为什么。\n屏幕上*亮着的地方*就是现在该点的，别的地方暂时点不动。" },
		{ t: "宝可梦卡牌是两个人对战。各带一副 60 张的卡组，用自己的宝可梦打倒对手的宝可梦，先拿完 6 张*奖赏卡*的人获胜。" },
		{ t: "开局双方各抽 7 张手牌。\n先从手牌里选 1 只*基础宝可梦*放到*战斗场*，它是你第一只上场战斗的宝可梦。", pos: "top" } ],
		why: "这一局先让「咩利羊」上场。" },
	{ title: "开局准备", pages: [
		{ t: "手牌里其余的基础宝可梦可以放到*备战区*，最多 5 只。\n战斗宝可梦倒下以后，要从备战区派一只接替；没有宝可梦可派，就输了。所以备战区最好别空着。", pos: "top" } ],
		why: "把「飘飘雏」放到备战区。" },
	{ title: "认识牌桌", pages: [
		{ t: "对局开始了，先认一下牌桌。\n这是你的*战斗场*：只有站在这里的宝可梦能使用招式，对手的招式一般也打在它身上。", at: "myActive" },
		{ t: "这一排是你的*备战区*。这里的宝可梦先做准备，随时可以接替上场。", at: "myBench" },
		{ t: "上半边是对手的场地，和你的一样：这是对手的战斗宝可梦，它上面那一排是对手的备战区。", at: "oppActive" },
		{ t: "这是你的*奖赏卡*：开局时从牌库里扣下的 6 张，背面朝上。每打倒对手 1 只宝可梦，就拿 1 张。", at: "myPrizes" },
		{ t: "这里是*牌库*还剩多少张；右边是*弃牌区*，用过的卡和倒下的宝可梦都放进去，点它可以翻看。", at: "myPiles" },
		{ t: "最下面是你的*手牌*。每个回合一开始，会自动从牌库抽 1 张牌，刚抽到的那张标着「新」。", at: "hand" },
		{ t: "*第一课：能量。*\n宝可梦使用招式需要能量。每个回合，可以从手牌给自己的 1 只宝可梦贴 1 张能量——只能贴 1 张。" } ],
		why: "给战斗场上的咩利羊贴 1 张雷能量。" },
	{ title: "物品卡", pages: [
		{ t: "手牌里的「超级球」是一张*物品*卡。\n物品卡在自己的回合里想用几张就用几张，用完放进弃牌区。", at: "card:超级球" } ],
		why: "用一张「超级球」。" },
	{ title: "物品卡", pages: [
		{ t: "「超级球」的效果：看牌库最上面的 7 张，从里面选 1 张宝可梦拿到手牌。\n标着「不可选」的那几张不是宝可梦。", pos: "top" } ],
		why: "拿一只「飘飘雏」。" },
	{ title: "放宝可梦", pages: [
		{ t: "拿到的「飘飘雏」是基础宝可梦。\n基础宝可梦可以在自己的回合里直接从手牌放到备战区，不限次数。", at: "card:飘飘雏" } ],
		why: "把它放到备战区。" },
	{ title: "先攻的第一个回合", pages: [
		{ t: "手牌里还有一张「妮莫」，它是*支援者*卡。\n先攻玩家的第一个回合有两条限制：*不能用支援者*，也*不能使用招式*。", at: "card:妮莫" },
		{ t: "所以这个回合能做的事已经做完了。\n结束回合以后轮到对手行动，看看它做什么；想跳过动画，点一下牌桌。", at: "endTurn" } ],
		why: "结束这个回合。" },
	{ title: "进化", pages: [
		{ t: "对手刚才做了三件事：用支援者「妮莫」抽了 3 张牌，给它的战斗宝可梦贴了 1 张能量，然后用招式「撞击」打了你的咩利羊。\n后攻的一方，第一个回合就能用支援者和招式。" },
		{ t: "咩利羊受到 10 点伤害，HP 从 60 变成 50。\n伤害会一直留在宝可梦身上；HP 变成 0，宝可梦就*昏厥*。", at: "myActive" },
		{ t: "*第二课：进化。*\n手牌里的「超能艳鸵」是 1 阶进化宝可梦，卡上写着「由 飘飘雏 进化」：把它叠到场上的飘飘雏身上，飘飘雏就进化了。", at: "card:超能艳鸵" },
		{ t: "进化有两条限制：宝可梦刚放上场的那个回合不能进化；双方各自的第一个回合也不能进化。\n现在是你的第二个回合，两只飘飘雏都不是这个回合才放的，可以进化了。" } ],
		why: "让备战区的飘飘雏进化。" },
	{ title: "给备战区贴能量", pages: [
		{ t: "进化以后，HP 和招式都换成了新卡上的（HP 50 → 130）；身上的伤害和能量会留着。", at: "myBench0" },
		{ t: "超能艳鸵的招式「精神闪光」需要 1 个*超*能量。\n招式要哪种属性的能量，就得贴哪种；能量也可以贴给备战区的宝可梦，提前做准备。" } ],
		why: "给超能艳鸵贴 1 张超能量。" },
	{ title: "支援者卡", pages: [
		{ t: "现在可以用「妮莫」了。\n*支援者*卡的效果比较强，所以每个回合只能用 1 张。「妮莫」的效果是从牌库抽 3 张牌。", at: "card:妮莫" } ],
		why: "用「妮莫」抽 3 张牌。" },
	{ title: "撤退", pages: [
		{ t: "*第三课：撤退。*\n咩利羊现在只打得出 10 点伤害，而超能艳鸵已经准备好了。把战斗宝可梦换回备战区、换另一只上来，叫做*撤退*。" },
		{ t: "撤退要付*撤退费用*：从战斗宝可梦身上弃掉同样数量的能量（咩利羊是 1 个）。每个回合只能撤退 1 次。", at: "myActive" } ],
		why: "让咩利羊撤退。" },
	{ title: "撤退", pages: [],
		why: "换超能艳鸵上场。" },
	{ title: "使用招式", pages: [
		{ t: "超能艳鸵上场了；咩利羊回到备战区，它身上那张雷能量进了弃牌区。", at: "myActive" },
		{ t: "*第四课：招式。*\n招式左边的符号是它需要的能量，右边的数字是伤害。「精神闪光」造成 50 点伤害，对手的豆蟋蟀正好只有 50 HP。", at: "oppActive" },
		{ t: "使用招式以后，你的回合就结束了。所以要做的准备都做完，最后再用招式。" } ],
		why: "用「精神闪光」攻击。" },
	{ title: "奖赏卡", free: true, pages: [
		{ t: "对手的豆蟋蟀*昏厥*了！\n每打倒对手 1 只宝可梦，就拿 1 张奖赏卡加入手牌；打倒的是「宝可梦ex」，拿 2 张。", pos: "top" } ],
		why: "奖赏卡背面朝上，点哪一张都可以。" }
];
// after the last recorded input, when the player's next turn has begun
const AFTER = [
	{ t: "刚才对手的战斗宝可梦倒下后，它从备战区派了另一只上场。\n战斗宝可梦倒下、备战区又没有宝可梦可派的话，就直接输了。", at: "oppActive" },
	{ t: "*怎么算赢*，满足任意一条就行：\n① 先拿完自己的 6 张奖赏卡；\n② 对手场上一只宝可梦都不剩；\n③ 对手的回合开始时，牌库已经空了、抽不到牌。" },
	{ t: "*一个回合的顺序*：\n① 抽 1 张牌；\n② 随意做准备：放宝可梦、进化、贴 1 张能量、用训练家卡、撤退；\n③ 使用招式，回合结束。不想攻击，就点「结束回合」。" },
	{ t: "带着走的部分到这里结束，接下来你自己把这一局打完。\n不知道该做什么，点牌桌右边的*教练*；规则记不清，左上角菜单里有*规则速查*。", at: "coach" }
];
const LESSON = { match: MATCH, steps: STEPS.map(function (s, i) { return Object.assign({ fp: RECORDED[i] ? RECORDED[i][0] : "", entry: RECORDED[i] ? RECORDED[i][1] : null }, s); }), after: AFTER };

// is this what the lesson has at this place? (for an action only what was done counts, not where it stood in the list)
function sameEntry(step, entry) {
	if (!step || !entry || !step.entry) return false;
	if (entry[0] !== step.entry[0]) return false;
	if (step.free) return entry[1] === step.entry[1];
	if (entry[0] === "a") return entry[2] === step.entry[2];
	return entry[1] === step.entry[1] && JSON.stringify(entry[2]) === JSON.stringify(step.entry[2]);
}
// how far the inputs made so far follow the lesson: the number of leading inputs that are the lesson's
function followed(journal) {
	let n = 0;
	while (n < journal.length && n < LESSON.steps.length && sameEntry(LESSON.steps[n], journal[n])) n++;
	return n;
}

// ------------------------------------------------------------------ hints for the rest of the match
const TYPE_ZH = { G: "草", R: "火", W: "水", L: "雷", P: "超", F: "斗", D: "恶", M: "钢", N: "龙", C: "无色" };
// how many more energy cards a cost still needs with these energies attached ("*": a special energy, taken as one
// energy of whatever is asked for - good enough for a hint, the rules engine has the last word on what can be used)
function missing(cost, letters) {
	const need = {}, have = {};
	let plain = 0, wild = 0;
	for (const ch of String(cost || "")) { if (ch === "C") plain++; else need[ch] = (need[ch] || 0) + 1; }
	for (const l of letters) { if (l === "*") wild++; else have[l] = (have[l] || 0) + 1; }
	let typed = 0, spare = 0;
	for (const k of Object.keys(need)) typed += Math.max(0, need[k] - (have[k] || 0));
	for (const k of Object.keys(have)) spare += Math.max(0, have[k] - (need[k] || 0));
	const w = Math.min(wild, typed);
	typed -= w; spare += wild - w;
	return typed + Math.max(0, plain - spare);
}
const PROMPT_HELP = {
	starting_player_choice: "硬币是你赢了，由你决定先攻还是后攻。先攻的第一个回合不能使用招式和支援者；后攻的第一个回合就可以攻击。",
	mulligan_extra_draw: "对手起手没有基础宝可梦，重抽了手牌。作为补偿，你可以多抽牌；一般都抽。",
	setup_active: "从手牌里选 1 只基础宝可梦放到战斗场。HP 高一些、或者很快能用上招式的比较合适。",
	setup_bench: "其余的基础宝可梦可以放到备战区（最多 5 只），也可以先留在手里。备战区最好别空着。",
	take_prize: "你打倒了对手的宝可梦：拿 1 张奖赏卡加入手牌。奖赏卡背面朝上，点哪一张都可以。",
	send_out: "你的战斗宝可梦昏厥了。从备战区选 1 只上场接替。",
	retreat_energy: "选出要弃掉的能量来支付撤退费用，数量要正好够。",
	retreat_bench: "选 1 只备战宝可梦换上场。",
	heavy_baton_target: "选 1 只备战宝可梦，接收昏厥的宝可梦身上的能量。",
	exp_share_target: "可以把昏厥的宝可梦身上的 1 个基本能量转给这只宝可梦，也可以不转。"
};
const MODE_HELP = {
	pick: "这是一张卡的效果要你做选择：按上面写的数量点选，再点下面的按钮确认。",
	slots: "这是一张卡的效果要你选宝可梦：点要选的那只，再确认。",
	assign: "这是要你把东西分给宝可梦：先点上面要分配的那一张，再点下面的目标；分完点确定。",
	counters: "这是要你放伤害指示物：用加减号决定每只宝可梦身上放几个（每个 10 点伤害），放完点确定。"
};
// What can be done right now, in plain words.
//   lib: { card(uid) -> card data as shown, zh(text) -> text with the engine's wording put into Chinese }
//   pend: what the match is waiting for (Match.pending())
// Returns { state: "main" | "prompt" | "ai" | "over", lines: [{ k: what it is about, t: text, done: nothing to do there }] }
function advise(m, lib, pend) {
	const out = { state: "", lines: [] };
	const add = function (k, t, done) { out.lines.push({ k: k, t: t, done: !!done }); };
	const q = function (n) { return "「" + n + "」"; };
	const uniq = function (a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); };
	if (!pend || pend.type === "over") { out.state = "over"; return out; }
	if (pend.type === "ai") { out.state = "ai"; add("wait", "现在是对手在行动，等它做完。想跳过动画，点一下牌桌。"); return out; }
	if (pend.type === "prompt") {
		out.state = "prompt";
		const p = pend.prompt;
		add("prompt", PROMPT_HELP[p.kind] || MODE_HELP[p.mode] || "按面板上写的要求选择。");
		if (!PROMPT_HELP[p.kind]) add("peek", "想先看看场面，点面板右上的「看牌桌」，看完再点「回到选择」。");
		return out;
	}
	out.state = "main";
	const s = m.snapshot();
	const legal = m.legal();
	const me = s.players[0], opp = s.players[1];
	const of = function (kind) { return legal.filter(function (a) { return a.kind === kind; }); };
	const cardName = function (a) { return a.card && a.card.card_data ? String(lib.zh(String(a.card.card_data.name))) : ""; };
	const slotName = function (a) { return a.slot ? String(lib.zh(String(a.slot.get_pokemon_name()))) : ""; };
	const cardType = function (a) { return a.card && a.card.card_data ? String(a.card.card_data.card_type) : ""; };
	const letters = function (sv) { return sv.energies.map(function (e) { const c = lib.card(e.uid); return c && c.card_type === "Basic Energy" ? String(c.energy_provides || "C").charAt(0) : "*"; }); };
	const attacksOf = function (sv) { const c = lib.card(sv.top.uid); return (c && c.attacks) || []; };

	// Pokémon
	const basics = uniq(of("play_basic_to_bench").map(cardName));
	if (basics.length) add("bench", "可以把" + basics.map(q).join("、") + "放到备战区。" + (me.bench.length ? "" : "备战区现在是空的：战斗宝可梦倒下，你就输了。"));
	else if (!me.bench.length) add("bench", "备战区是空的，手里也没有可以放的基础宝可梦。先保护好战斗宝可梦。");
	const evo = uniq(of("evolve").map(function (a) { return q(slotName(a)) + " → " + q(cardName(a)); }));
	if (evo.length) add("evolve", "可以进化：" + evo.join("，") + "。");

	// energy
	const attach = of("attach_energy");
	if (s.flags.energy) add("energy", "这个回合已经贴过能量了（每回合 1 张）。", true);
	else if (!attach.length) add("energy", "这个回合还没贴能量，不过手牌里没有能量卡。", true);
	else {
		// the Pokémon that a card in the hand brings closest to an attack: the Active one first
		const mine = [me.active].concat(me.bench).filter(Boolean);
		let best = null;
		for (const a of attach) {
			const sv = mine.find(function (x) { return x.key === a.slotKey; });
			const c = a.card && a.card.card_data ? lib.card(a.card.card_data.get_uid()) : null;
			if (!sv || !c) continue;
			const l = c.card_type === "Basic Energy" ? String(c.energy_provides || "C").charAt(0) : "*";
			const have = letters(sv);
			for (const at of attacksOf(sv)) {
				const before = missing(at.cost, have), after = missing(at.cost, have.concat([l]));
				if (after >= before) continue;
				const score = (sv.isActive ? 0 : 10 + mine.indexOf(sv)) + after * 3;
				if (!best || score < best.score) best = { score: score, slot: sv.top.name, energy: cardName(a), attack: at.name, left: after };
			}
		}
		if (best) add("energy", "这个回合还没贴能量。可以给" + q(lib.zh(best.slot)) + "贴" + q(best.energy) + "：" + (best.left ? "离招式" + q(lib.zh(best.attack)) + "还差 " + best.left + " 个能量。" : "贴上就够用招式" + q(lib.zh(best.attack)) + "了。"));
		else add("energy", "这个回合还没贴能量。手牌里有" + uniq(attach.map(cardName)).map(q).join("、") + "，可以贴给接下来要用的宝可梦。");
	}

	// trainer cards and abilities
	const trainers = of("play_trainer");
	const items = uniq(trainers.filter(function (a) { return cardType(a) === "Item"; }).map(cardName));
	const sup = uniq(trainers.filter(function (a) { return cardType(a) === "Supporter"; }).map(cardName));
	const tools = uniq(of("attach_tool").map(cardName));
	const stad = uniq(of("play_stadium").map(cardName));
	if (items.length) add("item", "可以用的物品：" + items.map(q).join("、") + "（物品不限张数）。");
	if (tools.length) add("tool", "可以装的宝可梦道具：" + tools.map(q).join("、") + "（每只宝可梦 1 个）。");
	if (sup.length) add("supporter", "可以用的支援者：" + sup.map(q).join("、") + "（每回合只能用 1 张）。");
	else if (s.flags.supporter) add("supporter", "这个回合已经用过支援者了。", true);
	else if (s.turn === 1 && s.first === 0 && me.hand.some(function (c) { return c.type === "Supporter"; })) add("supporter", "先攻的第一个回合不能用支援者。", true);
	if (stad.length) add("stadium", "可以放出竞技场：" + stad.map(q).join("、") + "。");
	const abil = uniq(of("use_ability").map(function (a) { return q(slotName(a)) + "的" + q(lib.zh(String(a.name || ""))); }));
	if (abil.length) add("ability", "可以用的特性：" + abil.join("、") + "。");

	// attacks
	let canAttack = false;
	const infos = m.attackInfo();
	for (const at of infos) {
		const name = q(lib.zh(at.name));
		if (at.can) {
			canAttack = true;
			const dmg = at.preview != null && at.preview > 0 ? at.preview : (parseInt(String(at.damage).replace(/[^0-9]/g, ""), 10) || 0);
			const ko = opp.active && dmg > 0 && dmg >= opp.active.hp;
			add("attack", "可以用招式" + name + (dmg ? "，伤害 " + dmg : "") + (ko ? "，够打倒对手的" + q(lib.zh(opp.active.top.name)) : "") + "。");
		} else if (at.reason) add("attack", "招式" + name + "现在用不了：" + String(lib.zh(at.reason)).replace(/[。.]$/, "") + "。", true);
	}
	if (!infos.length && me.active) add("attack", "战斗宝可梦没有招式可用。", true);
	// retreat: worth a word when the Active Pokémon cannot attack
	if (of("retreat").length && !canAttack) {
		const ready = me.bench.find(function (sv) { return attacksOf(sv).some(function (at) { return missing(at.cost, letters(sv)) === 0; }); });
		if (ready) add("retreat", "战斗宝可梦现在攻击不了，备战区的" + q(lib.zh(ready.top.name)) + "能量已经够了：可以撤退，换它上来。");
		else add("retreat", "可以撤退（要弃掉 " + (me.active ? me.active.retreat : 0) + " 个能量），换一只备战宝可梦上场。");
	}
	add("end", canAttack ? "准备都做完以后再用招式：用了招式，回合就结束。" : "没有别的要做了，就点「结束回合」。");
	return out;
}

// ------------------------------------------------------------------ the rules at a glance
// Each section: [id, title, blocks]. A block is a paragraph (a string), ["ul", items], ["fig", name] or ["note", text].
// Every statement here was held against what the rules engine of this tool does (tools/test/tutor.js repeats the
// checks that can be made mechanically).
const RULES = [
	["goal", "怎么算赢", [
		"两个人各用一副 60 张的卡组对战。满足下面任意一条，就赢了：",
		["ul", ["先拿完自己的 6 张*奖赏卡*（每打倒对手 1 只宝可梦拿 1 张）。", "对手场上一只宝可梦都不剩（战斗宝可梦倒下，备战区又没有宝可梦可以上场）。", "对手的回合开始时，牌库已经空了，抽不到牌。"]] ]],
	["table", "牌桌上的各个区", [
		["fig", "table"],
		["ul", ["*战斗场*：1 只宝可梦。只有它能使用招式，对手的招式一般也打在它身上。", "*备战区*：最多 5 只。在这里做准备，随时接替上场。", "*牌库*：自己的卡组，背面朝上，每回合从上面抽 1 张。", "*弃牌区*：用过的卡、倒下的宝可梦。点它可以翻看，双方的都能看。", "*奖赏卡*：开局从牌库上面扣下的 6 张，背面朝上。", "*手牌*：只有自己能看，张数没有上限。", "*竞技场*：双方共用一个位置，场上同时只有 1 张竞技场卡。"]] ]],
	["setup", "开局准备", [
		["ul", ["各自洗牌，抽 7 张手牌。", "从手牌里选 1 只*基础宝可梦*放到战斗场；其余的基础宝可梦可以放到备战区（最多 5 只）。", "手牌里一只基础宝可梦都没有：把手牌洗回牌库，重新抽 7 张。对手可以因此多抽牌（重抽了几次，就可以多抽几张）。", "各从牌库上面拿 6 张，背面朝上放好，作为奖赏卡。", "投硬币决定先后攻，赢的人来选。"]],
		["note", "这个工具里：首页可以直接指定「我先攻」或「对手先攻」；选「投硬币」时，硬币是你赢了才会问你。"] ]],
	["turn", "一个回合能做什么", [
		["fig", "turn"],
		"第 ② 步里的事可以按任意顺序做，能做几次看下面：",
		["ul", ["把手牌里的基础宝可梦放到备战区：不限次数。", "进化场上的宝可梦：不限次数。", "从手牌给自己的 1 只宝可梦贴 1 张能量：*每回合 1 次*。", "用训练家卡：物品不限；支援者*每回合 1 张*；竞技场*每回合 1 张*。", "让战斗宝可梦撤退：*每回合 1 次*。", "用宝可梦的特性：看卡上写的。"]],
		"使用招式以后回合就结束，所以招式放在最后。也可以不攻击，直接结束回合。",
		"每个回合结束后有一次*宝可梦检查*，处理中毒、灼伤这些特殊状态。",
		["note", "先攻玩家的第一个回合：不能使用招式，也不能用支援者。"] ]],
	["card", "怎么看一张宝可梦卡", [
		["fig", "card"],
		["ul", ["*阶段*：基础、1 阶进化、2 阶进化。进化卡上写着由谁进化而来。", "*HP*：能承受多少伤害。受到的伤害累计达到 HP，宝可梦就昏厥。", "*属性*：草、火、水、雷、超、斗、恶、钢、龙、无色。", "*招式*：左边是需要的能量，中间是名字，右边是伤害；下面的小字是附带的效果。", "*特性*：有的宝可梦有。它不是招式，用了以后还可以再用招式。", "*弱点、抗性、撤退*：在卡的最下面，见后面几节。"]] ]],
	["energy", "能量和招式", [
		["fig", "types"],
		["ul", ["招式左边画着几个能量符号，宝可梦身上就得贴着那么多能量，才能用这个招式。", "符号是哪种属性，就要那种属性的能量；*无色*的符号用什么能量都可以。", "使用招式不会消耗能量，能量一直留在宝可梦身上——除非招式的文字写着要弃掉。", "伤害是招式右边的数字；带「+」或「×」的，要按招式的文字来算。"]] ]],
	["evolve", "进化", [
		["ul", ["把手牌里的进化卡叠到场上对应的宝可梦身上：基础 → 1 阶进化 → 2 阶进化，一级一级来。", "进化以后，HP、招式、弱点都按新的卡算；身上的伤害、能量、道具留着；特殊状态会解除。", "这个回合刚放上场的宝可梦不能进化；同一只宝可梦一个回合只能进化一次。", "双方各自的第一个回合都不能进化。"]] ]],
	["trainer", "训练家卡", [
		["ul", ["*物品*：自己的回合里想用几张都行，用完进弃牌区。", "*宝可梦道具*：装在自己的 1 只宝可梦身上，一直有效；每只宝可梦只能装 1 个。", "*支援者*：每个回合只能用 1 张。先攻玩家的第一个回合不能用。", "*竞技场*：放在场上，对双方都有效；每个回合只能放 1 张。新的竞技场放出来，旧的就进弃牌区；不能放和场上同名的。"]] ]],
	["damage", "伤害、弱点和抗性", [
		["ul", ["招式的伤害打在对手的战斗宝可梦身上，记在它身上不会自己消失。", "*弱点*：被打的宝可梦的弱点，正好是出招宝可梦的属性时，伤害按卡上写的加倍（一般是 ×2）。", "*抗性*：被打的宝可梦的抗性是出招宝可梦的属性时，伤害按卡上写的减少（一般是 −30）。", "弱点和抗性只对战斗宝可梦计算；打到备战宝可梦身上的伤害不算。"]] ]],
	["ko", "昏厥和奖赏卡", [
		["ul", ["宝可梦受到的伤害达到它的 HP，就*昏厥*：它和身上所有的卡一起进弃牌区。", "打倒它的一方拿 1 张奖赏卡加入手牌；倒下的是*宝可梦ex*（还有早些年的宝可梦V、VSTAR），拿 2 张。", "战斗宝可梦昏厥后，它的主人从备战区选 1 只上场；没有宝可梦可以上场，就输了。"]] ]],
	["retreat", "撤退", [
		["ul", ["自己的回合里，可以把战斗宝可梦和 1 只备战宝可梦对调，每回合 1 次。", "要从战斗宝可梦身上弃掉和*撤退费用*同样多的能量（什么属性都行）；费用是 0 就不用弃。", "睡眠、麻痹中的宝可梦不能撤退。", "回到备战区以后，特殊状态会解除。"]] ]],
	["status", "特殊状态", [
		"只有战斗宝可梦会陷入特殊状态；回到备战区或者进化，状态就解除。",
		["ul", ["*中毒*：每次宝可梦检查，受到 10 点伤害。", "*灼伤*：每次宝可梦检查，受到 20 点伤害，然后投硬币，正面就恢复。", "*睡眠*：不能使用招式，不能撤退。每次宝可梦检查投硬币，正面就醒来。", "*麻痹*：不能使用招式，不能撤退。过完自己的下一个回合就恢复。", "*混乱*：使用招式前先投硬币；反面的话招式落空，自己反而受到 30 点伤害。"]],
		"睡眠、麻痹、混乱三种不会同时存在，新的会顶掉旧的；中毒和灼伤可以和别的状态叠在一起。" ]],
	["ex", "宝可梦ex 和卡组", [
		["ul", ["名字后面带 *ex* 的宝可梦更强，但它昏厥时对手拿 2 张奖赏卡。早些年的宝可梦V、VSTAR 也是这样。", "*太晶*宝可梦ex 在备战区时，不受招式的伤害。", "一副卡组正好 60 张；同名的卡最多放 4 张，基本能量不限张数。带 ACE SPEC 标记的卡，整副卡组只能放 1 张。"]] ]],
	["how", "这个工具怎么点", [
		["ul", ["*出牌*：点手牌里的一张卡。下面会出现「使用」「放到备战区」这样的按钮；要选对象的（贴能量、进化），场上能选的宝可梦会亮起来，点它。", "手牌上方有一道橙色短线的，是现在能用的卡。", "*招式、特性、撤退*：点自己场上的那只宝可梦（或者点「招式」），在弹出的详情里选。用不了的会写明原因。", "*看卡*：点场上任何一只宝可梦、竞技场、弃牌区都能看；手牌点一下，再点「详情」。", "*立体检视*：详情里点那张大图，这张卡会单独放大——按住拖动可以转动它、翻到背面，高罕卡带闪光。", "要你做选择的面板可以点「看牌桌」先收起来，看完场面再点「回到选择」。", "对手行动时有动画，点一下牌桌可以跳过这一段；「设置」里可以调速度，也可以关掉。", "*点错了*：右下角的弯箭头把自己的上一步撤回来，连着点可以一步步往回撤（教练带着走的那一段除外）。", "左上角的菜单里有撤回上一步、对战记录、规则速查、暂时离开（之后可以回来接着打）、换牌桌背景和认输。"]] ]]
];

// ====================================================================== the part that touches the page
function install(App) {
	const h = App.h, icon = App.icon, clear = App.clear;
	let core = null;
	const q = function (n) { return "「" + n + "」"; };
	const STEPS_N = LESSON.steps.length;
	// T: the coach. mode "guide" while it leads, "free" afterwards; page: how many pages of the current step were read;
	// tips: what has been explained once in the free part; block: what taps are let through ("" all, "page" only the
	// coach's own buttons, "tap" also the lit thing, "watch" none: the opponent is moving)
	// freeAt: how long the journal was when the coach let go (only what the player did alone can be taken back)
	const T = { mode: "guide", page: 0, stepAt: 0, freeAt: null, tips: [], notice: "", block: "", allowEl: null, view: "", revealFor: "", lost: 0, sheetAt: null, sheetSince: 0, raf: 0, timer: 0, el: null, fpKey: "", fpOk: true };

	function lib() { return { card: core.card, zh: function (t) { return core.zhText(App.zhMsg ? App.zhMsg(String(t)) : String(t)); } }; }
	function lessonOn() { const P = App.battlePeek ? App.battlePeek() : null; return P && P.match && P.match.opts.tutorial && !P.match.over ? P : null; }
	function remember() {
		const P = lessonOn();
		if (!P) return;
		core.setTutor({ cur: { journal: P.match.journal, mode: T.mode, page: T.page, tips: T.tips, freeAt: T.mode === "free" ? freeFrom(P.match) : null, t: Date.now() } });
	}

	// ------------------------------------------------------------ the coach's own elements
	function dom() {
		if (T.el) return T.el;
		const root = h("div", { id: "coach", class: "coach", hidden: true });
		const dim = h("div", { class: "coach-dim", hidden: true });
		const ring = h("div", { class: "coach-ring", hidden: true });
		const card = h("div", { class: "coach-card", role: "dialog", "aria-live": "polite", hidden: true });
		const pill = h("button", { type: "button", class: "coach-pill", hidden: true, onclick: openCoach }, icon("cap"), "教练");
		root.appendChild(dim); root.appendChild(ring); root.appendChild(card); root.appendChild(pill);
		document.body.appendChild(root);
		T.el = { root: root, dim: dim, ring: ring, card: card, pill: pill };
		return T.el;
	}
	// text with *bold* parts; line breaks are kept by the stylesheet
	function rich(tag, cls, text) {
		const el = h(tag, { class: cls });
		String(text).split("*").forEach(function (part, i) { if (part) el.appendChild(i % 2 ? h("b", { text: part }) : document.createTextNode(core.zhText(part))); });
		return el;
	}
	function hideAll() {
		if (!T.el) return;
		T.el.root.hidden = true; T.el.dim.hidden = true; T.el.ring.hidden = true; T.el.card.hidden = true; T.el.pill.hidden = true;
		T.block = ""; T.allowEl = null; T.view = "";
	}
	function stop() { hideAll(); if (T.timer) { clearInterval(T.timer); T.timer = 0; } }
	function rectOf(els) {
		let r = null;
		for (const el of els) {
			if (!el) continue;
			const b = el.getBoundingClientRect();
			if (!b.width && !b.height) continue;
			r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
		}
		return r;
	}
	// bring something that is scrolled out of sight into view (the hand scrolls sideways, sheets scroll down)
	function reveal(el) {
		for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
			const cs = getComputedStyle(p);
			const a = el.getBoundingClientRect(), b = p.getBoundingClientRect();
			if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1 && (a.left < b.left + 4 || a.right > b.right - 4)) p.scrollLeft += (a.left + a.right) / 2 - (b.left + b.right) / 2;
			if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1 && (a.top < b.top + 4 || a.bottom > b.bottom - 4)) p.scrollTop += (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2;
		}
	}
	// Puts the ring around what is lit and the card where it does not cover it.  o: { els, pos, dim, pulse }
	function layout(o) {
		const el = dom();
		const W = window.innerWidth, H = window.innerHeight;
		const probe = getComputedStyle(el.root);
		const safeT = parseFloat(probe.paddingTop) || 0, safeB = parseFloat(probe.paddingBottom) || 0;
		const r = o.els && o.els.length ? rectOf(o.els) : null;
		el.ring.hidden = !r;
		el.dim.hidden = !!r || !o.dim;
		if (r) {
			const pad = 5, min = 3;                                         // a little air around what is lit, and never off the screen
			const x0 = Math.max(min, r.left - pad), y0 = Math.max(min, r.top - pad), x1 = Math.min(W - min, r.right + pad), y1 = Math.min(H - min, r.bottom + pad);
			el.ring.style.left = Math.round(x0) + "px"; el.ring.style.top = Math.round(y0) + "px";
			el.ring.style.width = Math.max(0, Math.round(x1 - x0)) + "px"; el.ring.style.height = Math.max(0, Math.round(y1 - y0)) + "px";
		}
		el.card.hidden = false;
		const cw = el.card.offsetWidth, ch = el.card.offsetHeight, gap = 14, edge = 10;
		let top;
		if (r) {
			const above = r.top - safeT - edge, below = H - r.bottom - safeB - edge;
			if (below >= ch + gap && (below >= above || above < ch + gap)) top = r.bottom + gap;
			else if (above >= ch + gap) top = r.top - gap - ch;
			else top = (r.top + r.bottom) / 2 > H / 2 ? safeT + edge : H - safeB - edge - ch;         // nowhere to go: the far end of the screen
		} else if (o.pos === "top") top = safeT + edge + 4;
		else if (o.pos === "bottom") top = H - safeB - edge - ch;
		else top = Math.max(safeT + edge, (H - ch) * 0.4);
		top = Math.max(safeT + edge, Math.min(top, H - safeB - edge - ch));
		let left = r ? (r.left + r.right) / 2 - cw / 2 : (W - cw) / 2;
		left = Math.max(edge, Math.min(left, W - edge - cw));
		el.card.style.left = Math.round(left) + "px"; el.card.style.top = Math.round(top) + "px";
	}
	// o: { key, kind: "page" | "tap" | "watch", title, prog, text, todo, buttons: [{ id, label, primary, onClick }] }
	function fill(o) {
		const el = dom();
		if (T.view === o.key) return;
		T.view = o.key;
		clear(el.card);
		el.root.className = "coach is-" + o.kind;
		el.card.appendChild(h("div", { class: "coach-head" }, h("span", { class: "coach-tag" }, icon("cap"), o.title || "新手教学"), o.prog ? h("span", { class: "coach-prog", text: o.prog }) : null,
			h("button", { type: "button", class: "coach-more", "aria-label": "教学菜单", onclick: lessonMenu }, icon("menu"))));
		if (o.text) el.card.appendChild(rich("p", "coach-text", o.text));
		if (o.todo) el.card.appendChild(h("p", { class: "coach-do" }, icon("target"), h("span", { text: o.todo })));
		if (o.buttons && o.buttons.length) {
			const row = h("div", { class: "coach-btns" });
			for (const b of o.buttons) row.appendChild(h("button", { type: "button", class: "btn btn-sm " + (b.primary ? "btn-primary" : "btn-plain"), "data-coach": b.id, onclick: b.onClick }, b.label));
			el.card.appendChild(row);
		}
	}
	function nudge() {
		const el = dom();
		el.root.classList.remove("nudge");
		void el.root.offsetWidth;
		el.root.classList.add("nudge");
	}

	// ------------------------------------------------------------ what a page lights up
	const SPOTS = {
		myActive: [".b-active.b-me .slot-a"], myBench: [".b-bench.b-me"], myBench0: [".b-bench.b-me > .slot"], oppActive: [".b-active.b-opp .slot-a"],
		myPrizes: ['[data-fx="myPrizes"]'], myPiles: [".b-bar .counts"], hand: [".b-hand"], endTurn: [".bar-btns .btn-end"], coach: ["#coach .coach-pill"]
	};
	function spot(at, P) {
		if (!at) return [];
		if (at.indexOf("card:") === 0) {
			const name = at.slice(5);
			const c = P.snap ? P.snap.players[0].hand.filter(function (x) { return core.card(x.uid) && core.card(x.uid).name === name; }).sort(function (a, b) { return a.id - b.id; })[0] : null;
			return c ? [document.querySelector('.hand-card[data-card="' + c.id + '"]')] : [];
		}
		return (SPOTS[at] || []).map(function (sel) { return document.querySelector(sel); });
	}
	function topSheet() {
		const all = document.querySelectorAll("#layer .sheet-wrap:not(.out):not(.min)");
		return all.length ? all[all.length - 1] : null;
	}
	function closeTap(sheet) {
		const b = sheet.querySelector('.sheet-head .btn-icon[aria-label="关闭"]') || sheet.querySelector(".sheet-foot .btn");
		return b ? { el: b, todo: "先关掉这个面板。" } : { wait: true };
	}

	// ------------------------------------------------------------ the one thing to tap next
	// Returns { el, todo } - what to light up and what to say -, { wait: true } while the table is not ready for it,
	// or null when the lesson's input cannot be made here (the coach then stops leading).
	function nextTap(P, st) {
		const m = P.match, e = st.entry;
		const sheet = topSheet();
		if (e[0] === "p") {
			if (!P.pend || P.pend.type !== "prompt") return P.pend && P.pend.type === "main" ? null : { wait: true };
			const p = P.prompt, ps = P.promptSheet;
			if (!p || !ps || ps.closed) return { wait: true };
			if (p.kind + "/" + (p.stepId || "") !== e[1]) return null;
			const box = ps.el;
			if (ps.min) { const pill = box.querySelector(".sheet-pill"); return pill ? { el: pill, todo: "点「" + pill.textContent.trim() + "」。" } : { wait: true }; }
			if (sheet && sheet !== box) return closeTap(sheet);                                  // something else lies on top of the choice
			const confirm = function () { const b = box.querySelector(".sheet-foot .btn-primary"); return b && !b.disabled ? { el: b, todo: "点「" + b.textContent.trim() + "」。" } : { wait: true }; };
			const tile = function (i) { return box.querySelector('.pick[data-pick="' + i + '"]'); };
			const pickAll = function (list, nameOf, last) {
				for (const i of list) {
					const t = tile(i);
					if (!t) return null;
					if (!t.classList.contains("on")) return { el: t, todo: "点" + q(nameOf(i)) + (last || "。") };
				}
				return confirm();
			};
			if (st.free && p.kind === "take_prize") { const g = box.querySelector(".prize-pick"); return g ? { el: g, todo: "点一张奖赏卡。" } : { wait: true }; }
			switch (p.kind) {
				case "setup_active": return pickAll([e[2]], function (i) { return p.cards[i].name; });
				case "setup_bench": return e[2].length ? pickAll(e[2], function (i) { return p.cards[i].name; }) : confirm();
				case "send_out": return pickAll([e[2]], function (i) { return p.slots[i].top.name; });
				case "retreat_bench": { const t = tile(e[2]); return t ? { el: t, todo: "点" + q(p.slots[e[2]].top.name) + "，换它上场。" } : null; }
				case "retreat_energy": return pickAll(e[2] || [], function (i) { return p.energies[i].name; });
				case "take_prize": { const b = box.querySelectorAll(".prize-btn")[e[2]]; return b && !b.classList.contains("gone") ? { el: b, todo: "点亮着的那张奖赏卡。" } : null; }
			}
			if ((p.mode === "pick" || p.mode === "slots") && Array.isArray(e[2])) {
				const nameOf = function (i) { const d = p.display.find(function (x) { return x.index === i; }); return d ? (d.t === "card" ? d.card.name : (d.t === "slot" ? d.slot.top.name : (d.label || d.text))) : ""; };
				return pickAll(e[2], nameOf);
			}
			return null;
		}
		// an action of the main phase
		if (!P.pend || P.pend.type !== "main") return P.pend && P.pend.type === "prompt" ? null : { wait: true };
		const a = P.legal.find(function (x) { return m.actSig(x) === e[2]; });
		if (!a) return null;
		const cardName = a.card && a.card.card_data ? core.zhText(String(a.card.card_data.name)) : "";
		const slotName = a.slot ? core.zhText(String(a.slot.get_pokemon_name())) : "";
		const active = a.slot && a.slot === m.gsm.game_state.players[0].active_pokemon;
		if (sheet) {
			const act = function (id) { return sheet.querySelector('[data-act="' + id + '"]'); };
			let b = null, todo = "";
			if (a.kind === "attack") { b = act("attack:" + a.attackIndex); todo = "点" + q(core.zhText(String(a.name || ""))) + "右边的「使用招式」。"; }
			else if (a.kind === "granted_attack") { b = act("granted"); todo = "点「使用招式」。"; }
			else if (a.kind === "retreat") { b = act("retreat"); todo = "点「撤退」。"; }
			else if (a.kind === "use_ability") { b = act("ability:" + a.abilityIndex); todo = "点特性右边的「使用」。"; }
			else if (a.kind === "use_stadium_effect") { b = act("stadium"); todo = "点「使用竞技场的效果」。"; }
			else if (a.kind === "end_turn" && sheet.classList.contains("sheet-confirm")) { b = sheet.querySelector(".sheet-foot .btn-primary"); todo = "点「结束回合」。"; }
			return b ? { el: b, todo: todo } : closeTap(sheet);
		}
		const handCard = function () { const c = document.querySelector('.hand-card[data-card="' + a.cardId + '"]'); return c ? { el: c, todo: "点手牌里的" + q(cardName) + "。" } : { wait: true }; };
		const slotEl = function () { return document.querySelector('.b-me [data-slot="' + a.slotKey + '"]'); };
		const selected = P.sel && P.sel.id === a.cardId;
		switch (a.kind) {
			case "attach_energy": case "attach_tool": case "evolve": {
				if (!selected) return handCard();
				const s = slotEl();
				return s ? { el: s, todo: "再点" + (active ? "战斗场上" : "备战区里") + "亮着的" + q(slotName) + "。" } : { wait: true };
			}
			case "play_basic_to_bench": case "play_trainer": case "play_stadium": {
				if (!selected) return handCard();
				const b = document.querySelector('.b-selbar [data-act="' + a.kind + '"]');
				return b ? { el: b, todo: "点「" + b.textContent.trim() + "」。" } : { wait: true };
			}
			case "attack": case "granted_attack": { const b = document.querySelector('.bar-btns [data-act="attacks"]'); return b ? { el: b, todo: "点下面的「招式」。" } : { wait: true }; }
			case "retreat": case "use_ability": { const s = slotEl(); return s ? { el: s, todo: "点" + (active ? "战斗场上" : "备战区里") + "的" + q(slotName) + "。" } : { wait: true }; }
			case "end_turn": { const b = document.querySelector(".bar-btns .btn-end"); return b ? { el: b, todo: "点「结束回合」。" } : { wait: true }; }
			case "use_stadium_effect": { const b = document.querySelector(".b-opp .stadium"); return b ? { el: b, todo: "点竞技场。" } : { wait: true }; }
		}
		return null;
	}

	// ------------------------------------------------------------ pages
	// pg: { t, at, pos }; o: { key, title, prog, back, next: label, onNext, P }
	function showPage(pg, o) {
		const el = dom();
		el.root.hidden = false;
		const buttons = [];
		if (o.back) buttons.push({ id: "back", label: "上一步", onClick: o.back });
		buttons.push({ id: "next", label: o.next || "下一步", primary: true, onClick: o.onNext });
		fill({ key: o.key, kind: "page", title: o.title, prog: o.prog, text: pg.t, buttons: buttons });
		el.pill.hidden = pg.at !== "coach";
		if (pg.at === "coach") placePill(o.P);
		const els = spot(pg.at, o.P).filter(Boolean);
		if (els.length && T.revealFor !== o.key) { T.revealFor = o.key; reveal(els[0]); }
		layout({ els: els, pos: pg.pos, dim: true });
		T.block = "page"; T.allowEl = null;
	}
	function placePill(P) {
		const el = dom();
		if (!P || !P.els || !P.els.myActive || !P.els.board) { el.pill.hidden = true; return; }
		const row = P.els.myActive.getBoundingClientRect(), board = P.els.board.getBoundingClientRect();
		el.pill.style.right = Math.round(window.innerWidth - board.right + 8) + "px";
		el.pill.style.top = Math.round(row.top + row.height / 2 - 20) + "px";
	}

	// ------------------------------------------------------------ the loop
	function tick() { if (!T.raf) T.raf = requestAnimationFrame(function () { T.raf = 0; sync(); }); }
	function sync() {
		const P = lessonOn();
		if (!P || !P.mounted || !P.els || P.match.error) { stop(); return; }
		if (!T.timer) T.timer = setInterval(sync, 160);
		const own = document.querySelector("#layer .sheet-coach:not(.out)");       // one of the coach's own sheets is open: it has the floor
		if (own) { hideAll(); return; }
		// a phone held sideways shows no table ("turn your phone"): nothing to point at, and while the coach leads nothing to tap
		if (P.els.board.offsetParent === null || getComputedStyle(P.els.board).visibility === "hidden") { hideAll(); if (T.mode === "guide") { T.el.root.hidden = false; T.block = "watch"; } return; }
		// while anything on the table is still moving the coach waits: what it would point at may not be in its place yet
		const fx = App.fxState(), busy = fx.busy || fx.active;
		if (T.mode === "guide") guide(P, busy); else free(P, busy);
	}
	// where the part the player plays alone begins: never after what has been played since, never before it began
	function freeFrom(m) { return Math.min(T.freeAt == null ? m.journal.length : T.freeAt, m.journal.length); }
	function letGo() { const P = lessonOn(); T.freeAt = P ? P.match.journal.length : 0; }
	function derail(why) {
		letGo();
		T.mode = "free"; T.page = 0; T.notice = why || "table";
		remember();
		T.view = "";
		sync();
	}
	function finishGuide(byChoice) {
		letGo();
		T.mode = "free"; T.page = 0;
		core.setTutor({ done: core.tutor().done || Date.now() });
		remember();
		T.view = "";
		if (byChoice) T.notice = "skip";
		sync();
	}
	function guide(P, busy) {
		const m = P.match, el = dom(), k = m.journal.length;
		if (followed(m.journal) < Math.min(k, STEPS_N)) { derail("inputs"); return; }
		if (T.stepAt !== k) { T.stepAt = k; T.page = 0; }                     // a new input was made: its pages start at the first
		const waiting = P.pend && (P.pend.type === "prompt" || P.pend.type === "main");
		el.root.hidden = false;
		if (!waiting || busy) {
			el.ring.hidden = true; el.dim.hidden = true; el.pill.hidden = true; T.allowEl = null;
			if (P.pend && P.pend.type === "ai" && P.snap && P.snap.phase !== "SETUP") {
				fill({ key: "watch", kind: "watch", title: "对手的回合", text: "看看它做了什么。点一下牌桌，可以跳过正在播的动画。" });
				layout({ els: [], pos: "bottom" });
				T.block = "watch";
			} else { el.card.hidden = true; T.view = ""; T.block = "watch"; }
			return;
		}
		// the table has to be the one the lesson was written for
		const fpKey = k + ":" + (m.logCount || 0) + ":" + P.pend.type;
		if (T.fpKey !== fpKey) { T.fpKey = fpKey; T.fpOk = k >= STEPS_N || fingerprint(m.snapshot()) === LESSON.steps[k].fp; }
		if (!T.fpOk) { derail("table"); return; }
		if (k >= STEPS_N) {
			// every recorded input has been made: closing words at the start of the player's next turn
			if (P.pend.type !== "main") { finishGuide(false); return; }
			const pages = LESSON.after;
			if (T.page >= pages.length) { finishGuide(false); return; }
			const last = T.page === pages.length - 1;
			showPage(pages[T.page], { key: "after:" + T.page, title: "小结", prog: (T.page + 1) + " / " + pages.length, P: P, next: last ? "开始自己打" : "下一步",
				back: T.page > 0 ? function () { T.page--; T.view = ""; remember(); sync(); } : null,
				onNext: function () { T.page++; T.view = ""; if (T.page >= pages.length) finishGuide(false); else { remember(); sync(); } } });
			return;
		}
		const st = LESSON.steps[k];
		const prog = "第 " + (k + 1) + " / " + STEPS_N + " 步";
		// a step that answers a choice explains it with the choice on screen
		if (st.entry[0] === "p" && !(P.promptSheet && !P.promptSheet.closed && settled(P.promptSheet.el))) { el.card.hidden = true; el.ring.hidden = true; el.dim.hidden = true; T.view = ""; T.block = "watch"; return; }
		if (T.page < st.pages.length) {
			showPage(st.pages[T.page], { key: "page:" + k + ":" + T.page, title: st.title, prog: prog, P: P,
				back: T.page > 0 ? function () { T.page--; T.view = ""; remember(); sync(); } : null,
				onNext: function () { T.page++; T.view = ""; remember(); sync(); } });
			return;
		}
		const tap = nextTap(P, st);
		if (!tap) { derail("tap"); return; }
		if (tap.wait || (tap.el && !settled(tap.el.closest ? tap.el.closest(".sheet-wrap") : null))) {
			if (++T.lost > 40) { derail("lost"); return; }                    // about six seconds without finding what to tap
			el.ring.hidden = true; el.dim.hidden = true; T.allowEl = null; T.block = "watch";
			el.root.classList.add("is-wait");                                 // the instruction on screen is about to change
			return;
		}
		T.lost = 0;
		el.root.classList.remove("is-wait");
		fill({ key: "tap:" + k + ":" + tap.todo, kind: "tap", title: st.title, prog: prog, text: st.why, todo: tap.todo });
		el.pill.hidden = true;
		const rk = "tap:" + k + ":" + tap.todo;
		if (T.revealFor !== rk) { T.revealFor = rk; reveal(tap.el); }
		layout({ els: [tap.el] });
		T.block = "tap"; T.allowEl = tap.el;
	}
	// a sheet slides in: what is in it has its place only once that is over
	function settled(sheet) {
		if (!sheet) return true;
		if (T.sheetAt !== sheet) { T.sheetAt = sheet; T.sheetSince = Date.now(); }
		return sheet.classList.contains("in") && Date.now() - T.sheetSince >= 300;
	}

	// ------------------------------------------------------------ after the guided part
	const TIPS = {
		send_out: { t: "你的战斗宝可梦*昏厥*了，对手拿走了 1 张奖赏卡（倒下的是宝可梦ex 的话是 2 张）。\n从备战区选 1 只上场接替。", pos: "top" },
		retreat_energy: { t: "撤退要弃掉能量：选出要弃的那几张，数量正好够撤退费用，再点下面的按钮。", pos: "top" },
		effect: { t: "这是一张卡的效果要你做选择：按面板上写的选好，再点下面的按钮。\n想先看看场面，点面板上的「看牌桌」。", pos: "top" },
		status: { t: "战斗宝可梦身上出现了*特殊状态*（卡角上的小标记）。\n中毒、灼伤、睡眠、麻痹、混乱各有各的效果，「规则速查」里都有。" },
		bench: { t: "你的备战区是空的。战斗宝可梦倒下而没有宝可梦接替，就直接输了：手里有基础宝可梦，先放一只到备战区。", at: "myBench" }
	};
	const NOTICE = {
		skip: "好，接下来你自己打。\n不知道该做什么，点牌桌右边的*教练*；规则记不清，左上角菜单里有*规则速查*。",
		table: "这一局的局面和教案上写的不一样了，教练不再一步一步带着走。\n接下来自己把这一局打完；不知道该做什么，点牌桌右边的*教练*。"
	};
	function dueTip(P) {
		const seen = function (id) { return T.tips.indexOf(id) >= 0; };
		if (P.pend.type === "prompt") {
			if (!P.promptSheet || P.promptSheet.closed || P.promptSheet.min || !settled(P.promptSheet.el)) return "";
			const p = P.prompt;
			if (p.kind === "send_out" && !seen("send_out")) return "send_out";
			if (p.kind === "retreat_energy" && !seen("retreat_energy")) return "retreat_energy";
			if ((p.kind === "effect_interaction" || p.mode) && !seen("effect")) return "effect";
			return "";
		}
		if (topSheet()) return "";
		const s = P.snap;
		if (!s) return "";
		const me = s.players[0], opp = s.players[1];
		if (!seen("status") && ((me.active && me.active.status.length) || (opp.active && opp.active.status.length))) return "status";
		if (!seen("bench") && !me.bench.length && P.legal.some(function (a) { return a.kind === "play_basic_to_bench"; })) return "bench";
		return "";
	}
	function free(P, busy) {
		const el = dom();
		el.root.hidden = false;
		const waiting = P.pend && (P.pend.type === "prompt" || P.pend.type === "main");
		if (waiting && !busy) {
			if (T.notice) {
				const text = NOTICE[T.notice] || NOTICE.table;
				showPage({ t: text, at: "coach" }, { key: "notice:" + T.notice, title: "新手教学", P: P, next: "知道了", onNext: function () { T.notice = ""; T.view = ""; remember(); sync(); } });
				return;
			}
			const id = dueTip(P);
			if (id) {
				showPage(TIPS[id], { key: "tip:" + id, title: "教练", P: P, next: "知道了", onNext: function () { T.tips.push(id); T.view = ""; remember(); sync(); } });
				return;
			}
		}
		el.card.hidden = true; el.ring.hidden = true; el.dim.hidden = true; T.view = ""; T.block = ""; T.allowEl = null;
		const sheet = document.querySelector("#layer .sheet-wrap:not(.out):not(.min), #layer .insp:not(.out)");
		el.pill.hidden = !!sheet;
		if (!sheet) placePill(P);
	}

	// is this where the coach wants the tap? (asked at the moment of the tap: the table may have been drawn afresh
	// since the ring was put up, and what is lit would then be a new element)
	function allowed(t) {
		if (T.allowEl && T.allowEl.isConnected !== false && T.allowEl.contains(t)) return true;
		const P = lessonOn();
		if (!P || T.mode !== "guide") return false;
		const st = LESSON.steps[P.match.journal.length];
		if (!st || T.page < st.pages.length) return false;
		const tap = nextTap(P, st);
		return !!(tap && tap.el && tap.el.contains(t));
	}
	// While the coach leads, a tap goes through only where the coach says so. (Capturing on the document: this runs
	// before anything on the page hears of the tap.)
	document.addEventListener("click", function (ev) {
		if (!T.block || !T.el || T.el.root.hidden) return;
		const t = ev.target;
		if (!t || !t.closest) return;
		if (T.el.root.contains(t) || t.closest(".sheet-coach")) return;                      // the coach's own buttons and sheets
		if (!t.closest("#app") && !t.closest("#layer")) return;                               // e.g. the notice that a new version is ready
		const swallow = function () { ev.stopPropagation(); ev.preventDefault(); };
		if (App.fxSkip && App.fxSkip()) { swallow(); tick(); return; }                        // while something is being shown, a tap only ends the showing
		if (T.block === "tap" && allowed(t)) { setTimeout(sync, 0); setTimeout(sync, 60); return; }
		swallow();
		if (T.block !== "watch") nudge();
	}, true);
	window.addEventListener("resize", function () { if (T.el && !T.el.root.hidden) { T.view = ""; tick(); } });

	// ------------------------------------------------------------ sheets of the coach
	function openCoach() {
		const P = lessonOn();
		if (!P) return;
		hideAll();
		const adv = advise(P.match, lib(), P.pend || P.match.pending());
		const list = h("ul", { class: "advice" });
		for (const ln of adv.lines) list.appendChild(h("li", { class: "advice-" + ln.k + (ln.done ? " done" : "") , text: ln.t }));
		const sub = adv.state === "main" ? "轮到你 · 这个回合可以做的事" : (adv.state === "prompt" ? "现在要你做一个选择" : "对手的回合");
		App.sheet({ title: "教练", sub: sub, className: "sheet-coach sheet-advice", body: [list, adv.state === "main" ? h("p", { class: "muted small", text: "顺序不固定，但招式要放在最后。能用的手牌上方有一道橙色短线。" }) : null],
			buttons: [{ label: "规则速查", kind: "plain", onClick: function (s) { s.close(); App.rules(); } }, { label: "知道了", kind: "primary", grow: true, onClick: function (s) { s.close(); } }], onClose: function () { setTimeout(tick, 200); } });
	}
	function lessonMenu() {
		const P = lessonOn();
		const leading = T.mode === "guide";
		hideAll();
		const s = App.sheet({ title: "新手教学", sub: leading ? "教练正带着走" : "自己打的部分", className: "sheet-coach", onClose: function () { setTimeout(tick, 200); }, body: h("div", { class: "menu" },
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "rules", onclick: function () { s.close(); App.rules(); } }, icon("book"), "规则速查"),
			leading ? h("button", { type: "button", class: "btn btn-plain", "data-coach": "skip", onclick: function () { s.close(); finishGuide(true); } }, icon("play"), "不用带了，我自己打") : null,
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "leave", onclick: function () { s.close(); App.go(""); } }, icon("home"), "暂时离开（教学进度会留着）"),
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "again", onclick: function () { s.close(); start(true); } }, icon("swap"), "从头再来"),
			P ? h("button", { type: "button", class: "btn btn-danger", "data-coach": "quit", onclick: function () { s.close(); quit(); } }, icon("flag"), "退出教学") : null) });
	}
	function quit() {
		let answered = false;
		hideAll();
		App.sheet({ title: "退出教学", className: "sheet-confirm sheet-coach", body: h("p", { class: "confirm-text", text: "退出以后这一局就不留了，也不记战绩。以后想上，可以从头再来。" }),
			buttons: [{ label: "接着上", kind: "plain", onClick: function (s) { answered = true; s.close(); } },
				{ label: "退出教学", kind: "danger", grow: true, onClick: function (s) { answered = true; s.close(); drop(); App.battleEnd(true); App.go(""); } }],
			onClose: function () { if (!answered) setTimeout(tick, 200); } });
	}
	function drop() { core.setTutor({ cur: null }); stop(); }

	// the lesson's match is over: no record is written, no colour lit
	function over(m, res) {
		stop();
		core.setTutor({ cur: null, done: core.tutor().done || Date.now() });
		const again = { playerDeck: MATCH.playerDeck, aiDeck: MATCH.aiDeck, first: "coin", level: 1 };
		App.sheet({ title: res.win ? "教学对局 · 你赢了" : "教学对局 · 这局输了", sub: App.zhResult(res.win, res.reason) + " · 共 " + res.turns + " 回合", closable: false, modal: true, peek: true, pillLabel: "回到结算",
			className: "sheet-over sheet-coach " + (res.win ? "win" : "lose"),
			body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? "胜" : "负" }),
				h("p", { text: res.win ? "打得不错。" : "输了也没关系，教学对局本来就是用来试的。" }),
				h("p", { class: "muted small", text: "教学对局不记战绩，也不点亮颜色。" }),
				h("p", { text: "接下来可以用同一副卡组，对最容易的「白」档电脑正式打一局。" })),
			buttons: [
				{ label: "回首页", kind: "plain", onClick: function (s) { s.close(); App.battleEnd(true); App.go(""); } },
				{ label: "再上一遍", kind: "plain", onClick: function (s) { s.close(); start(true); } },
				{ label: "正式打一局", kind: "primary", grow: true, onClick: function (s) { s.close(); App.battleEnd(true); App.startMatch(again); } }
			] });
	}

	// ------------------------------------------------------------ starting and coming back
	function start(fresh) {
		const P = lessonOn();
		if (!fresh && P) { App.go("battle"); return; }
		const saved = fresh ? null : core.tutor().cur;
		const journal = saved && saved.journal.length ? saved.journal : null;
		const note = journal ? App.toast("正在回到教学…", 20000) : null;
		setTimeout(function () {
			let complete = true;
			try {
				App.battleOpen(function () {
					const m = new core.Match(Object.assign({ tutorial: true }, MATCH));
					m.start();
					if (journal) complete = m.replay(journal).complete;
					return m;
				}, !!journal);
			} catch (e) {
				if (note) note.remove();
				App.battleEnd(true); core.setTutor({ cur: null });
				App.toast("教学没能开始：" + String(e && e.message ? e.message : e).slice(0, 80), 3500, "bad");
				App.render();
				return;
			}
			if (note) note.remove();
			if (!complete) { App.battleEnd(true); core.setTutor({ cur: null }); App.toast("上次的进度接不上了，从头开始", 3000); start(true); return; }
			T.mode = saved ? saved.mode : "guide"; T.page = saved ? saved.page : 0; T.stepAt = journal ? journal.length : 0; T.tips = saved ? saved.tips.slice() : []; T.notice = "";
			T.freeAt = saved && saved.mode === "free" ? (Number.isInteger(saved.freeAt) ? saved.freeAt : (journal ? journal.length : 0)) : null;
			T.view = ""; T.fpKey = ""; T.fpOk = true; T.lost = 0; T.revealFor = ""; T.sheetAt = null;
			remember();
			tick();
		}, journal ? 60 : 0);
	}
	// where the lesson stands, for the home screen and the settings
	function status() {
		const t = core.tutor(), P = lessonOn();
		const cur = P ? { journal: P.match.journal, mode: T.mode, freeAt: T.mode === "free" ? freeFrom(P.match) : null } : t.cur;
		return { done: t.done, skip: t.skip, going: !!cur, guided: cur ? cur.mode === "guide" : false, step: cur ? Math.min(cur.journal.length, STEPS_N) : 0, steps: STEPS_N,
			freeAt: cur && cur.mode === "free" && Number.isInteger(cur.freeAt) ? cur.freeAt : null };
	}
	// called by the table after every input of the player
	function save(m) {
		if (m && T.stepAt !== m.journal.length) { T.stepAt = m.journal.length; T.page = 0; }
		remember();
	}
	App.tutor = { start: start, quit: quit, drop: drop, over: over, save: save, tick: tick, status: status,
		reset: function () { App.battleEnd(true); stop(); },
		// for the tests: what the coach is doing, and "look at the table again now"
		state: function () { return { mode: T.mode, page: T.page, block: T.block, view: T.view, tips: T.tips.slice(), notice: T.notice }; },
		recheck: function () { T.fpKey = ""; T.view = ""; sync(); } };

	// the card on the home screen ("first": for somebody who has never played here) and in the settings
	App.tutorCard = function (where, redraw) {
		const st = status();
		const first = where === "first";
		const sec = h("section", { class: "panel tutor-card" + (first ? " panel-accent" : "") });
		let text = "没打过宝可梦卡牌也没关系：教练带着你打一局，每一步都告诉你点哪里、为什么。带着走完开局和头两个回合，后面你自己打完。";
		if (st.going) text = st.guided ? "教学上到一半：第 " + Math.min(st.step + 1, st.steps) + " / " + st.steps + " 步。" : "带着走的部分已经上完，那一局还没打完。";
		else if (st.done) text = "已经上过了。想复习可以再上一遍；规则随时能在「规则速查」里翻。";
		sec.appendChild(h("h2", { class: "tutor-title" }, icon("cap"), first ? "第一次来？先上新手教学" : "新手教学"));
		sec.appendChild(h("p", { class: "muted", text: text }));
		const row = h("div", { class: "btn-row" });
		if (st.going) {
			row.appendChild(h("button", { type: "button", class: "btn btn-primary", "data-tutor": "resume", onclick: function () { start(false); } }, icon("play"), "继续教学"));
			row.appendChild(h("button", { type: "button", class: "btn btn-ghost", "data-tutor": "restart", onclick: function () { start(true); } }, "从头再来"));
		} else row.appendChild(h("button", { type: "button", class: "btn " + (first || !st.done ? "btn-primary" : "btn-plain"), "data-tutor": "start", onclick: function () { start(true); } }, icon("play"), st.done ? "再上一遍" : "开始教学"));
		row.appendChild(h("button", { type: "button", class: "btn btn-plain", "data-tutor": "rules", onclick: function () { App.rules(); } }, icon("book"), "规则速查"));
		if (first) row.appendChild(h("button", { type: "button", class: "btn btn-ghost", "data-tutor": "later", onclick: function () { core.setTutor({ skip: true }); if (redraw) redraw(); } }, "以后再说"));
		sec.appendChild(row);
		return sec;
	};

	// ------------------------------------------------------------ the rules at a glance
	function figTable() {
		const box = function (cls, label) { return h("i", { class: "ft-box " + cls }, label ? h("span", { text: label }) : null); };
		const bench = function () { const r = h("div", { class: "ft-row" }); for (let i = 0; i < 5; i++) r.appendChild(box("ft-s")); r.appendChild(h("em", { text: "备战区" })); return r; };
		return h("div", { class: "fig fig-table", role: "img", "aria-label": "牌桌示意图：上面是对手的备战区和战斗场，中间有竞技场，下面是你的战斗场、备战区、奖赏卡、牌库、弃牌区和手牌" },
			h("div", { class: "ft-side" }, h("b", { class: "ft-who", text: "对手" }), bench(), h("div", { class: "ft-row" }, box("ft-a", "战斗场"), box("ft-st", "竞技场"))),
			h("div", { class: "ft-side ft-me" }, h("b", { class: "ft-who", text: "你" }), h("div", { class: "ft-row" }, box("ft-a", "战斗场")), bench(),
				h("div", { class: "ft-row ft-bar" }, box("ft-z", "奖赏卡 6 张"), box("ft-z", "牌库"), box("ft-z", "弃牌区")), h("div", { class: "ft-row" }, box("ft-hand", "手牌"))));
	}
	function figTurn() {
		const step = function (n, title, sub) { return h("div", { class: "fu-step" }, h("b", { text: n }), h("span", { text: title }), sub ? h("small", { text: sub }) : null); };
		return h("div", { class: "fig fig-turn" }, step("①", "抽 1 张牌"), h("i", { class: "fu-arrow", "aria-hidden": "true" }),
			step("②", "做准备", "放宝可梦 · 进化 · 贴能量 · 训练家卡 · 撤退 · 特性"), h("i", { class: "fu-arrow", "aria-hidden": "true" }), step("③", "使用招式", "回合结束"));
	}
	function figTypes() {
		const row = h("div", { class: "fig fig-types" });
		for (const k of Object.keys(TYPE_ZH)) row.appendChild(h("span", { class: "fy" }, App.energy(k), h("small", { text: TYPE_ZH[k] })));
		return row;
	}
	// a real card of the pool, drawn as text with its parts numbered
	function figCard() {
		const e = core.deckEntries(MATCH.playerDeck).find(function (x) { return x.card && x.card.card_type === "Pokemon" && x.card.stage === "Stage 1" && (x.card.attacks || []).length === 2 && !(x.card.abilities || []).length; });
		const c = e ? e.card : null;
		if (!c) return null;
		const n = function (t) { return h("b", { class: "fc-n", text: t }); };
		const card = h("div", { class: "fc-card " + App.typeClass(c) },
			h("div", { class: "fc-top" }, h("span", { class: "fc-stage" }, n("1"), App.STAGE_ZH[c.stage] || c.stage), h("span", { class: "fc-name", text: c.name }), h("span", { class: "fc-hp" }, n("2"), "HP " + c.hp, " ", n("3"), App.energy(c.energy_type, "sm"))),
			c.evolves_from ? h("div", { class: "fc-from", text: "由 " + c.evolves_from + " 进化" }) : null);
		(c.attacks || []).forEach(function (at, i) {
			card.appendChild(h("div", { class: "fc-at" }, i === 0 ? n("4") : h("b", { class: "fc-n fc-n0" }), App.cost(at.cost, "sm"), h("span", { class: "fc-at-name", text: at.name }), h("span", { class: "fc-at-dmg", text: at.damage || "" })));
		});
		const rc = Number(c.retreat_cost) || 0;
		card.appendChild(h("div", { class: "fc-foot" }, n("5"),
			h("span", null, "弱点 ", c.weakness_energy ? [App.energy(c.weakness_energy, "sm"), " " + (c.weakness_value || "")] : "—"),
			h("span", null, "抗性 ", c.resistance_energy ? [App.energy(c.resistance_energy, "sm"), " " + (c.resistance_value || "")] : "—"),
			h("span", null, "撤退 ", rc ? App.cost("C".repeat(rc), "sm") : "0")));
		const key = h("div", { class: "fc-key" });
		[["1", "阶段"], ["2", "HP"], ["3", "属性"], ["4", "招式：能量 · 名字 · 伤害"], ["5", "弱点 · 抗性 · 撤退费用"]].forEach(function (k) { key.appendChild(h("span", null, n(k[0]), k[1])); });
		return h("div", { class: "fig fig-card" }, card, key);
	}
	const FIGS = { table: figTable, turn: figTurn, types: figTypes, card: figCard };
	App.rules = function (focus) {
		hideAll();
		const nav = h("div", { class: "rules-nav" });
		const body = h("div", { class: "rules" });
		const secs = {};
		for (const sec of RULES) {
			const box = h("section", { class: "rules-sec", id: "rules-" + sec[0] }, h("h3", { text: sec[1] }));
			for (const b of sec[2]) {
				if (typeof b === "string") box.appendChild(rich("p", "", b));
				else if (b[0] === "ul") { const ul = h("ul"); for (const it of b[1]) ul.appendChild(rich("li", "", it)); box.appendChild(ul); }
				else if (b[0] === "note") box.appendChild(rich("p", "rules-note", b[1]));
				else if (b[0] === "fig" && FIGS[b[1]]) { const f = FIGS[b[1]](); if (f) box.appendChild(f); }
			}
			secs[sec[0]] = box;
			body.appendChild(box);
			nav.appendChild(h("button", { type: "button", class: "chip", "data-rule": sec[0], onclick: function () { jump(sec[0]); } }, sec[1]));
		}
		const sheet = App.sheet({ title: "规则速查", sub: "够打完一局的规则，都在这一页", className: "sheet-tall sheet-rules sheet-coach", body: body, onClose: function () { setTimeout(tick, 200); } });
		sheet.sheet.insertBefore(nav, sheet.body);
		function jump(id) {
			const el = secs[id];
			if (!el) return;
			sheet.body.scrollTop += el.getBoundingClientRect().top - sheet.body.getBoundingClientRect().top - 6;
			for (const b of nav.children) b.classList.toggle("on", b.dataset.rule === id);
		}
		if (focus) setTimeout(function () { jump(focus); }, 280);
		return sheet;
	};

	App.initTutor = function (c) { core = c; };
}
if (typeof window !== "undefined" && window.App) install(window.App);

return { MATCH: MATCH, LESSON: LESSON, RECORDED: RECORDED, RULES: RULES, TYPE_ZH: TYPE_ZH, hash32: hash32, fingerprint: fingerprint, fingerprintText: fingerprintText,
	sameEntry: sameEntry, followed: followed, missing: missing, advise: advise, install: install };
});
