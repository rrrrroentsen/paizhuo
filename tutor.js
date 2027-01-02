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
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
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
	{ title: T("开局准备"), pages: [
		{ t: T("欢迎来到*新手教学*！这一局我带着你打：每一步都告诉你点哪里、为什么。\n屏幕上*亮着的地方*就是现在该点的，别的地方暂时点不动。") },
		{ t: T("宝可梦卡牌是两个人对战。各带一副 60 张的卡组，用自己的宝可梦打倒对手的宝可梦，先拿完 6 张*奖赏卡*的人获胜。") },
		{ t: T("开局双方各抽 7 张手牌。\n先从手牌里选 1 只*基础宝可梦*放到*战斗场*，它是你第一只上场战斗的宝可梦。"), pos: "top" } ],
		why: T("这一局先让「咩利羊」上场。") },
	{ title: T("开局准备"), pages: [
		{ t: T("手牌里其余的基础宝可梦可以放到*备战区*，最多 5 只。\n战斗宝可梦倒下以后，要从备战区派一只接替；没有宝可梦可派，就输了。所以备战区最好别空着。"), pos: "top" } ],
		why: T("把「飘飘雏」放到备战区。") },
	{ title: T("认识牌桌"), pages: [
		{ t: T("对局开始了，先认一下牌桌。\n这是你的*战斗场*：只有站在这里的宝可梦能使用招式，对手的招式一般也打在它身上。"), at: "myActive" },
		{ t: T("这一排是你的*备战区*。这里的宝可梦先做准备，随时可以接替上场。"), at: "myBench" },
		{ t: T("上半边是对手的场地，和你的一样：这是对手的战斗宝可梦，它上面那一排是对手的备战区。"), at: "oppActive" },
		{ t: T("这是你的*奖赏卡*：开局时从牌库里扣下的 6 张，背面朝上。每打倒对手 1 只宝可梦，就拿 1 张。"), at: "myPrizes" },
		{ t: T("这里是*牌库*还剩多少张；右边是*弃牌区*，用过的卡和倒下的宝可梦都放进去，点它可以翻看。"), at: "myPiles" },
		{ t: T("最下面是你的*手牌*。每个回合一开始，会自动从牌库抽 1 张牌，刚抽到的那张标着「新」。"), at: "hand" },
		{ t: T("*第一课：能量。*\n宝可梦使用招式需要能量。每个回合，可以从手牌给自己的 1 只宝可梦贴 1 张能量——只能贴 1 张。") } ],
		why: T("给战斗场上的咩利羊贴 1 张雷能量。") },
	{ title: T("物品卡"), pages: [
		{ t: T("手牌里的「超级球」是一张*物品*卡。\n物品卡在自己的回合里想用几张就用几张，用完放进弃牌区。"), at: Z("card:超级球") } ],
		why: T("用一张「超级球」。") },
	{ title: T("物品卡"), pages: [
		{ t: T("「超级球」的效果：看牌库最上面的 7 张，从里面选 1 张宝可梦拿到手牌。\n标着「不可选」的那几张不是宝可梦。"), pos: "top" } ],
		why: T("拿一只「飘飘雏」。") },
	{ title: T("放宝可梦"), pages: [
		{ t: T("拿到的「飘飘雏」是基础宝可梦。\n基础宝可梦可以在自己的回合里直接从手牌放到备战区，不限次数。"), at: Z("card:飘飘雏") } ],
		why: T("把它放到备战区。") },
	{ title: T("先攻的第一个回合"), pages: [
		{ t: T("手牌里还有一张「妮莫」，它是*支援者*卡。\n先攻玩家的第一个回合有两条限制：*不能用支援者*，也*不能使用招式*。"), at: Z("card:妮莫") },
		{ t: T("所以这个回合能做的事已经做完了。\n结束回合以后轮到对手行动，看看它做什么；想跳过动画，点一下牌桌。"), at: "endTurn" } ],
		why: T("结束这个回合。") },
	{ title: T("进化"), pages: [
		{ t: T("对手刚才做了三件事：用支援者「妮莫」抽了 3 张牌，给它的战斗宝可梦贴了 1 张能量，然后用招式「撞击」打了你的咩利羊。\n后攻的一方，第一个回合就能用支援者和招式。") },
		{ t: T("咩利羊受到 10 点伤害，HP 从 60 变成 50。\n伤害会一直留在宝可梦身上；HP 变成 0，宝可梦就*昏厥*。"), at: "myActive" },
		{ t: T("*第二课：进化。*\n手牌里的「超能艳鸵」是 1 阶进化宝可梦，卡上写着「由 飘飘雏 进化」：把它叠到场上的飘飘雏身上，飘飘雏就进化了。"), at: Z("card:超能艳鸵") },
		{ t: T("进化有两条限制：宝可梦刚放上场的那个回合不能进化；双方各自的第一个回合也不能进化。\n现在是你的第二个回合，两只飘飘雏都不是这个回合才放的，可以进化了。") } ],
		why: T("让备战区的飘飘雏进化。") },
	{ title: T("给备战区贴能量"), pages: [
		{ t: T("进化以后，HP 和招式都换成了新卡上的（HP 50 → 130）；身上的伤害和能量会留着。"), at: "myBench0" },
		{ t: T("超能艳鸵的招式「精神闪光」需要 1 个*超*能量。\n招式要哪种属性的能量，就得贴哪种；能量也可以贴给备战区的宝可梦，提前做准备。") } ],
		why: T("给超能艳鸵贴 1 张超能量。") },
	{ title: T("支援者卡"), pages: [
		{ t: T("现在可以用「妮莫」了。\n*支援者*卡的效果比较强，所以每个回合只能用 1 张。「妮莫」的效果是从牌库抽 3 张牌。"), at: Z("card:妮莫") } ],
		why: T("用「妮莫」抽 3 张牌。") },
	{ title: T("撤退"), pages: [
		{ t: T("*第三课：撤退。*\n咩利羊现在只打得出 10 点伤害，而超能艳鸵已经准备好了。把战斗宝可梦换回备战区、换另一只上来，叫做*撤退*。") },
		{ t: T("撤退要付*撤退费用*：从战斗宝可梦身上弃掉同样数量的能量（咩利羊是 1 个）。每个回合只能撤退 1 次。"), at: "myActive" } ],
		why: T("让咩利羊撤退。") },
	{ title: T("撤退"), pages: [],
		why: T("换超能艳鸵上场。") },
	{ title: T("使用招式"), pages: [
		{ t: T("超能艳鸵上场了；咩利羊回到备战区，它身上那张雷能量进了弃牌区。"), at: "myActive" },
		{ t: T("*第四课：招式。*\n招式左边的符号是它需要的能量，右边的数字是伤害。「精神闪光」造成 50 点伤害，对手的豆蟋蟀正好只有 50 HP。"), at: "oppActive" },
		{ t: T("使用招式以后，你的回合就结束了。所以要做的准备都做完，最后再用招式。") } ],
		why: T("用「精神闪光」攻击。") },
	{ title: T("奖赏卡"), free: true, pages: [
		{ t: T("对手的豆蟋蟀*昏厥*了！\n每打倒对手 1 只宝可梦，就拿 1 张奖赏卡加入手牌；打倒的是「宝可梦ex」，拿 2 张。"), pos: "top" } ],
		why: T("奖赏卡背面朝上，点哪一张都可以。") }
];
// after the last recorded input, when the player's next turn has begun
const AFTER = [
	{ t: T("刚才对手的战斗宝可梦倒下后，它从备战区派了另一只上场。\n战斗宝可梦倒下、备战区又没有宝可梦可派的话，就直接输了。"), at: "oppActive" },
	{ t: T("*怎么算赢*，满足任意一条就行：\n① 先拿完自己的 6 张奖赏卡；\n② 对手场上一只宝可梦都不剩；\n③ 对手的回合开始时，牌库已经空了、抽不到牌。") },
	{ t: T("*一个回合的顺序*：\n① 抽 1 张牌；\n② 随意做准备：放宝可梦、进化、贴 1 张能量、用训练家卡、撤退；\n③ 使用招式，回合结束。不想攻击，就点「结束回合」。") },
	{ t: T("带着走的部分到这里结束，接下来你自己把这一局打完。\n不知道该做什么，点牌桌右边的*教练*；规则记不清，左上角菜单里有*规则速查*。"), at: "coach" }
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
const TYPE_ZH = { G: T("草"), R: T("火"), W: T("水"), L: T("雷"), P: T("超"), F: T("斗"), D: T("恶"), M: T("钢"), N: T("龙"), C: T("无色") };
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
	starting_player_choice: T("硬币是你赢了，由你决定先攻还是后攻。先攻的第一个回合不能使用招式和支援者；后攻的第一个回合就可以攻击。"),
	mulligan_extra_draw: T("对手起手没有基础宝可梦，重抽了手牌。作为补偿，你可以多抽牌；一般都抽。"),
	setup_active: T("从手牌里选 1 只基础宝可梦放到战斗场。HP 高一些、或者很快能用上招式的比较合适。"),
	setup_bench: T("其余的基础宝可梦可以放到备战区（最多 5 只），也可以先留在手里。备战区最好别空着。"),
	take_prize: T("你打倒了对手的宝可梦：拿 1 张奖赏卡加入手牌。奖赏卡背面朝上，点哪一张都可以。"),
	send_out: T("你的战斗宝可梦昏厥了。从备战区选 1 只上场接替。"),
	retreat_energy: T("选出要弃掉的能量来支付撤退费用，数量要正好够。"),
	retreat_bench: T("选 1 只备战宝可梦换上场。"),
	heavy_baton_target: T("选 1 只备战宝可梦，接收昏厥的宝可梦身上的能量。"),
	exp_share_target: T("可以把昏厥的宝可梦身上的 1 个基本能量转给这只宝可梦，也可以不转。")
};
const MODE_HELP = {
	pick: T("这是一张卡的效果要你做选择：按上面写的数量点选，再点下面的按钮确认。"),
	slots: T("这是一张卡的效果要你选宝可梦：点要选的那只，再确认。"),
	assign: T("这是要你把东西分给宝可梦：先点上面要分配的那一张，再点下面的目标；分完点确定。"),
	counters: T("这是要你放伤害指示物：用加减号决定每只宝可梦身上放几个（每个 10 点伤害），放完点确定。")
};
// What can be done right now, in plain words.
//   lib: { card(uid) -> card data as shown, zh(text) -> text with the engine's wording put into Chinese }
//   pend: what the match is waiting for (Match.pending())
// Returns { state: "main" | "prompt" | "ai" | "over", lines: [{ k: what it is about, t: text, done: nothing to do there }] }
function advise(m, lib, pend) {
	const out = { state: "", lines: [] };
	const add = function (k, t, done) { out.lines.push({ k: k, t: t, done: !!done }); };
	const q = function (n) { return T("「{0}」", n); };
	const uniq = function (a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); };
	if (!pend || pend.type === "over") { out.state = "over"; return out; }
	if (pend.type === "ai") { out.state = "ai"; add("wait", T("现在是对手在行动，等它做完。想跳过动画，点一下牌桌。")); return out; }
	if (pend.type === "prompt") {
		out.state = "prompt";
		const p = pend.prompt;
		add("prompt", PROMPT_HELP[p.kind] || MODE_HELP[p.mode] || T("按面板上写的要求选择。"));
		if (!PROMPT_HELP[p.kind]) add("peek", T("想先看看场面，点面板右上的「看牌桌」，看完再点「回到选择」。"));
		// a choice among cards or Pokémon: each of them can be read before it is chosen (battle.js, the "i" mark)
		const things = [].concat(p.cards || [], p.slots || [], p.energies || []).length > 0 || [].concat(p.display || [], p.targets || []).some(function (e) { return e && (e.t === "slot" || !!e.card); });
		if (things && !p.hidden) add("more", T("不认识的卡，点它的「i」标记看详情。"));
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
	if (basics.length) add("bench", T("可以把{0}放到备战区。{1}", basics.map(q).join(T("、")), me.bench.length ? "" : T("备战区现在是空的：战斗宝可梦倒下，你就输了。")));
	else if (!me.bench.length) add("bench", T("备战区是空的，手里也没有可以放的基础宝可梦。先保护好战斗宝可梦。"));
	const evo = uniq(of("evolve").map(function (a) { return q(slotName(a)) + " → " + q(cardName(a)); }));
	if (evo.length) add("evolve", T("可以进化：{0}。", evo.join(T("，"))));

	// energy
	const attach = of("attach_energy");
	if (s.flags.energy) add("energy", T("这个回合已经贴过能量了（每回合 1 张）。"), true);
	else if (!attach.length) add("energy", T("这个回合还没贴能量，不过手牌里没有能量卡。"), true);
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
		if (best) add("energy", T("这个回合还没贴能量。可以给{0}贴{1}：{2}", q(lib.zh(best.slot)), q(best.energy), best.left ? T("离招式{0}还差 {1} 个能量。", q(lib.zh(best.attack)), best.left) : T("贴上就够用招式{0}了。", q(lib.zh(best.attack)))));
		else add("energy", T("这个回合还没贴能量。手牌里有{0}，可以贴给接下来要用的宝可梦。", uniq(attach.map(cardName)).map(q).join(T("、"))));
	}

	// trainer cards and abilities
	const trainers = of("play_trainer");
	const items = uniq(trainers.filter(function (a) { return cardType(a) === "Item"; }).map(cardName));
	const sup = uniq(trainers.filter(function (a) { return cardType(a) === "Supporter"; }).map(cardName));
	const tools = uniq(of("attach_tool").map(cardName));
	const stad = uniq(of("play_stadium").map(cardName));
	if (items.length) add("item", T("可以用的物品：{0}（物品不限张数）。", items.map(q).join(T("、"))));
	if (tools.length) add("tool", T("可以装的宝可梦道具：{0}（每只宝可梦 1 个）。", tools.map(q).join(T("、"))));
	if (sup.length) add("supporter", T("可以用的支援者：{0}（每回合只能用 1 张）。", sup.map(q).join(T("、"))));
	else if (s.flags.supporter) add("supporter", T("这个回合已经用过支援者了。"), true);
	else if (s.turn === 1 && s.first === 0 && me.hand.some(function (c) { return c.type === "Supporter"; })) add("supporter", T("先攻的第一个回合不能用支援者。"), true);
	if (stad.length) add("stadium", T("可以放出竞技场：{0}。", stad.map(q).join(T("、"))));
	const abil = uniq(of("use_ability").map(function (a) { return T("{0}的{1}", q(slotName(a)), q(lib.zh(String(a.name || "")))); }));
	if (abil.length) add("ability", T("可以用的特性：{0}。", abil.join(T("、"))));

	// attacks
	let canAttack = false;
	const infos = m.attackInfo();
	for (const at of infos) {
		const name = q(lib.zh(at.name));
		if (at.can) {
			canAttack = true;
			const dmg = at.preview != null && at.preview > 0 ? at.preview : (parseInt(String(at.damage).replace(/[^0-9]/g, ""), 10) || 0);
			const ko = opp.active && dmg > 0 && dmg >= opp.active.hp;
			add("attack", T("可以用招式{0}{1}{2}。", name, dmg ? T("，伤害 {0}", dmg) : "", ko ? T("，够打倒对手的{0}", q(lib.zh(opp.active.top.name))) : ""));
		} else if (at.reason) add("attack", T("招式{0}现在用不了：{1}。", name, String(lib.zh(at.reason)).replace(/[。.]$/, "")), true);
	}
	if (!infos.length && me.active) add("attack", T("战斗宝可梦没有招式可用。"), true);
	// retreat: worth a word when the Active Pokémon cannot attack
	if (of("retreat").length && !canAttack) {
		const ready = me.bench.find(function (sv) { return attacksOf(sv).some(function (at) { return missing(at.cost, letters(sv)) === 0; }); });
		if (ready) add("retreat", T("战斗宝可梦现在攻击不了，备战区的{0}能量已经够了：可以撤退，换它上来。", q(lib.zh(ready.top.name))));
		else add("retreat", T("可以撤退（要弃掉 {0} 个能量），换一只备战宝可梦上场。", me.active ? me.active.retreat : 0));
	}
	add("end", canAttack ? T("准备都做完以后再用招式：用了招式，回合就结束。") : T("没有别的要做了，就点「结束回合」。"));
	return out;
}

// ------------------------------------------------------------------ the rules at a glance
// Each section: [id, title, blocks]. A block is a paragraph (a string), ["ul", items], ["fig", name] or ["note", text].
// Every statement here was held against what the rules engine of this tool does (tools/test/tutor.js repeats the
// checks that can be made mechanically).
const RULES = [
	["goal", T("怎么算赢"), [
		T("两个人各用一副 60 张的卡组对战。满足下面任意一条，就赢了："),
		["ul", [T("先拿完自己的 6 张*奖赏卡*（每打倒对手 1 只宝可梦拿 1 张）。"), T("对手场上一只宝可梦都不剩（战斗宝可梦倒下，备战区又没有宝可梦可以上场）。"), T("对手的回合开始时，牌库已经空了，抽不到牌。")]] ]],
	["table", T("牌桌上的各个区"), [
		["fig", "table"],
		["ul", [T("*战斗场*：1 只宝可梦。只有它能使用招式，对手的招式一般也打在它身上。"), T("*备战区*：最多 5 只。在这里做准备，随时接替上场。"), T("*牌库*：自己的卡组，背面朝上，每回合从上面抽 1 张。"), T("*弃牌区*：用过的卡、倒下的宝可梦。点它可以翻看，双方的都能看。"), T("*奖赏卡*：开局从牌库上面扣下的 6 张，背面朝上。"), T("*手牌*：只有自己能看，张数没有上限。"), T("*竞技场*：双方共用一个位置，场上同时只有 1 张竞技场卡。")]] ]],
	["setup", T("开局准备"), [
		["ul", [T("各自洗牌，抽 7 张手牌。"), T("从手牌里选 1 只*基础宝可梦*放到战斗场；其余的基础宝可梦可以放到备战区（最多 5 只）。"), T("手牌里一只基础宝可梦都没有：把手牌洗回牌库，重新抽 7 张。对手可以因此多抽牌（重抽了几次，就可以多抽几张）。"), T("各从牌库上面拿 6 张，背面朝上放好，作为奖赏卡。"), T("投硬币决定先后攻，赢的人来选。")]],
		["note", T("这个工具里：首页可以直接指定「我先攻」或「对手先攻」；选「投硬币」时，硬币是你赢了才会问你。")] ]],
	["turn", T("一个回合能做什么"), [
		["fig", "turn"],
		T("第 ② 步里的事可以按任意顺序做，能做几次看下面："),
		["ul", [T("把手牌里的基础宝可梦放到备战区：不限次数。"), T("进化场上的宝可梦：不限次数。"), T("从手牌给自己的 1 只宝可梦贴 1 张能量：*每回合 1 次*。"), T("用训练家卡：物品不限；支援者*每回合 1 张*；竞技场*每回合 1 张*。"), T("让战斗宝可梦撤退：*每回合 1 次*。"), T("用宝可梦的特性：看卡上写的。")]],
		T("使用招式以后回合就结束，所以招式放在最后。也可以不攻击，直接结束回合。"),
		T("每个回合结束后有一次*宝可梦检查*，处理中毒、灼伤这些特殊状态。"),
		["note", T("先攻玩家的第一个回合：不能使用招式，也不能用支援者。")] ]],
	["card", T("怎么看一张宝可梦卡"), [
		["fig", "card"],
		["ul", [T("*阶段*：基础、1 阶进化、2 阶进化。进化卡上写着由谁进化而来。"), T("*HP*：能承受多少伤害。受到的伤害累计达到 HP，宝可梦就昏厥。"), T("*属性*：草、火、水、雷、超、斗、恶、钢、龙、无色。"), T("*招式*：左边是需要的能量，中间是名字，右边是伤害；下面的小字是附带的效果。"), T("*特性*：有的宝可梦有。它不是招式，用了以后还可以再用招式。"), T("*弱点、抗性、撤退*：在卡的最下面，见后面几节。")]] ]],
	["energy", T("能量和招式"), [
		["fig", "types"],
		["ul", [T("招式左边画着几个能量符号，宝可梦身上就得贴着那么多能量，才能用这个招式。"), T("符号是哪种属性，就要那种属性的能量；*无色*的符号用什么能量都可以。"), T("使用招式不会消耗能量，能量一直留在宝可梦身上——除非招式的文字写着要弃掉。"), T("伤害是招式右边的数字；带「+」或「×」的，要按招式的文字来算。")]] ]],
	["evolve", T("进化"), [
		["ul", [T("把手牌里的进化卡叠到场上对应的宝可梦身上：基础 → 1 阶进化 → 2 阶进化，一级一级来。"), T("进化以后，HP、招式、弱点都按新的卡算；身上的伤害、能量、道具留着；特殊状态会解除。"), T("这个回合刚放上场的宝可梦不能进化；同一只宝可梦一个回合只能进化一次。"), T("双方各自的第一个回合都不能进化。")]] ]],
	["trainer", T("训练家卡"), [
		["ul", [T("*物品*：自己的回合里想用几张都行，用完进弃牌区。"), T("*宝可梦道具*：装在自己的 1 只宝可梦身上，一直有效；每只宝可梦只能装 1 个。"), T("*支援者*：每个回合只能用 1 张。先攻玩家的第一个回合不能用。"), T("*竞技场*：放在场上，对双方都有效；每个回合只能放 1 张。新的竞技场放出来，旧的就进弃牌区；不能放和场上同名的。")]] ]],
	["damage", T("伤害、弱点和抗性"), [
		["ul", [T("招式的伤害打在对手的战斗宝可梦身上，记在它身上不会自己消失。"), T("*弱点*：被打的宝可梦的弱点，正好是出招宝可梦的属性时，伤害按卡上写的加倍（一般是 ×2）。"), T("*抗性*：被打的宝可梦的抗性是出招宝可梦的属性时，伤害按卡上写的减少（一般是 −30）。"), T("弱点和抗性只对战斗宝可梦计算；打到备战宝可梦身上的伤害不算。")]] ]],
	["ko", T("昏厥和奖赏卡"), [
		["ul", [T("宝可梦受到的伤害达到它的 HP，就*昏厥*：它和身上所有的卡一起进弃牌区。"), T("打倒它的一方拿 1 张奖赏卡加入手牌；倒下的是*宝可梦ex*（还有早些年的宝可梦V、VSTAR），拿 2 张。"), T("战斗宝可梦昏厥后，它的主人从备战区选 1 只上场；没有宝可梦可以上场，就输了。")]] ]],
	["retreat", T("撤退"), [
		["ul", [T("自己的回合里，可以把战斗宝可梦和 1 只备战宝可梦对调，每回合 1 次。"), T("要从战斗宝可梦身上弃掉和*撤退费用*同样多的能量（什么属性都行）；费用是 0 就不用弃。"), T("睡眠、麻痹中的宝可梦不能撤退。"), T("回到备战区以后，特殊状态会解除。")]] ]],
	["status", T("特殊状态"), [
		T("只有战斗宝可梦会陷入特殊状态；回到备战区或者进化，状态就解除。"),
		["ul", [T("*中毒*：每次宝可梦检查，受到 10 点伤害。"), T("*灼伤*：每次宝可梦检查，受到 20 点伤害，然后投硬币，正面就恢复。"), T("*睡眠*：不能使用招式，不能撤退。每次宝可梦检查投硬币，正面就醒来。"), T("*麻痹*：不能使用招式，不能撤退。过完自己的下一个回合就恢复。"), T("*混乱*：使用招式前先投硬币；反面的话招式落空，自己反而受到 30 点伤害。")]],
		T("睡眠、麻痹、混乱三种不会同时存在，新的会顶掉旧的；中毒和灼伤可以和别的状态叠在一起。") ]],
	["ex", T("宝可梦ex 和卡组"), [
		["ul", [T("名字后面带 *ex* 的宝可梦更强，但它昏厥时对手拿 2 张奖赏卡。早些年的宝可梦V、VSTAR 也是这样。"), T("*太晶*宝可梦ex 在备战区时，不受招式的伤害。"), T("一副卡组正好 60 张；同名的卡最多放 4 张，基本能量不限张数。带 ACE SPEC 标记的卡，整副卡组只能放 1 张。")]] ]],
	["how", T("这个工具怎么点"), [
		["ul", [T("*出牌*：点手牌里的一张卡。下面会出现「使用」「放到备战区」这样的按钮；要选对象的（贴能量、进化），场上能选的宝可梦会亮起来，点它。"), T("手牌上方有一道橙色短线的，是现在能用的卡。"), T("*招式、特性、撤退*：点自己场上的那只宝可梦（或者点「招式」），在弹出的详情里选。用不了的会写明原因。"), T("*看卡*：点场上任何一只宝可梦、竞技场、弃牌区都能看；手牌点一下，再点「详情」；要你选卡的面板里，点那张卡的「i」标记。"), T("*立体检视*：详情里点那张大图，这张卡会单独放大——按住拖动可以转动它、翻到背面，高罕卡带闪光。"), T("要你做选择的面板可以点「看牌桌」先收起来，看完场面再点「回到选择」。"), T("对手行动时有动画，点一下牌桌可以跳过这一段；「设置」里可以调速度，也可以关掉。"), T("*点错了*：右下角的弯箭头把自己的上一步撤回来，连着点可以一步步往回撤（教练带着走的那一段除外）。"), T("左上角的菜单里有撤回上一步、对战记录、规则速查、暂时离开（之后可以回来接着打）、换牌桌背景和认输。")]] ]]
];

// ====================================================================== the part that touches the page
function install(App) {
	const h = App.h, icon = App.icon, clear = App.clear;
	let core = null;
	const q = function (n) { return T("「{0}」", n); };
	const STEPS_N = LESSON.steps.length;
	// T: the coach. mode "guide" while it leads, "free" afterwards; page: how many pages of the current step were read;
	// tips: what has been explained once in the free part; block: what taps are let through ("" all, "page" only the
	// coach's own buttons, "tap" also the lit thing, "watch" none: the opponent is moving)
	// freeAt: how long the journal was when the coach let go (only what the player did alone can be taken back)
	const TS = { mode: "guide", page: 0, stepAt: 0, freeAt: null, tips: [], notice: "", block: "", allowEl: null, view: "", revealFor: "", lost: 0, sheetAt: null, sheetSince: 0, raf: 0, timer: 0, el: null, fpKey: "", fpOk: true };

	function lib() { return { card: core.card, zh: function (t) { return core.zhText(App.zhMsg ? App.zhMsg(String(t)) : String(t)); } }; }
	function lessonOn() { const P = App.battlePeek ? App.battlePeek() : null; return P && P.match && P.match.opts.tutorial && !P.match.over ? P : null; }
	function remember() {
		const P = lessonOn();
		if (!P) return;
		core.setTutor({ cur: { journal: P.match.journal, mode: TS.mode, page: TS.page, tips: TS.tips, freeAt: TS.mode === "free" ? freeFrom(P.match) : null, t: Date.now() } });
	}

	// ------------------------------------------------------------ the coach's own elements
	function dom() {
		if (TS.el) return TS.el;
		const root = h("div", { id: "coach", class: "coach", hidden: true });
		const dim = h("div", { class: "coach-dim", hidden: true });
		const ring = h("div", { class: "coach-ring", hidden: true });
		const card = h("div", { class: "coach-card", role: "dialog", "aria-live": "polite", hidden: true });
		const pill = h("button", { type: "button", class: "coach-pill", hidden: true, onclick: openCoach }, icon("cap"), T("教练"));
		root.appendChild(dim); root.appendChild(ring); root.appendChild(card); root.appendChild(pill);
		document.body.appendChild(root);
		TS.el = { root: root, dim: dim, ring: ring, card: card, pill: pill };
		return TS.el;
	}
	// text with *bold* parts; line breaks are kept by the stylesheet
	function rich(tag, cls, text) {
		const el = h(tag, { class: cls });
		String(text).split("*").forEach(function (part, i) { if (part) el.appendChild(i % 2 ? h("b", { text: part }) : document.createTextNode(core.zhText(part))); });
		return el;
	}
	function hideAll() {
		if (!TS.el) return;
		TS.el.root.hidden = true; TS.el.dim.hidden = true; TS.el.ring.hidden = true; TS.el.card.hidden = true; TS.el.pill.hidden = true;
		TS.block = ""; TS.allowEl = null; TS.view = "";
	}
	function stop() { hideAll(); if (TS.timer) { clearInterval(TS.timer); TS.timer = 0; } }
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
		if (TS.view === o.key) return;
		TS.view = o.key;
		clear(el.card);
		el.root.className = "coach is-" + o.kind;
		el.card.appendChild(h("div", { class: "coach-head" }, h("span", { class: "coach-tag" }, icon("cap"), o.title || T("新手教学")), o.prog ? h("span", { class: "coach-prog", text: o.prog }) : null,
			h("button", { type: "button", class: "coach-more", "aria-label": T("教学菜单"), onclick: lessonMenu }, icon("menu"))));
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
			const c = P.snap ? P.snap.players[0].hand.filter(function (x) { const zc = core.zhCard(x.uid); return zc && zc.name === name; }).sort(function (a, b) { return a.id - b.id; })[0] : null;
			return c ? [document.querySelector('.hand-card[data-card="' + c.id + '"]')] : [];
		}
		return (SPOTS[at] || []).map(function (sel) { return document.querySelector(sel); });
	}
	function topSheet() {
		const all = document.querySelectorAll("#layer .sheet-wrap:not(.out):not(.min)");
		return all.length ? all[all.length - 1] : null;
	}
	function closeTap(sheet) {
		const b = sheet.querySelector('.sheet-head .btn-icon[aria-label="' + T("关闭") + '"]') || sheet.querySelector(".sheet-foot .btn");
		return b ? { el: b, todo: T("先关掉这个面板。") } : { wait: true };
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
			if (ps.min) { const pill = box.querySelector(".sheet-pill"); return pill ? { el: pill, todo: T("点「{0}」。", pill.textContent.trim()) } : { wait: true }; }
			if (sheet && sheet !== box) return closeTap(sheet);                                  // something else lies on top of the choice
			const confirm = function () { const b = box.querySelector(".sheet-foot .btn-primary"); return b && !b.disabled ? { el: b, todo: T("点「{0}」。", b.textContent.trim()) } : { wait: true }; };
			const tile = function (i) { return box.querySelector('.pick[data-pick="' + i + '"]'); };
			const pickAll = function (list, nameOf, last) {
				for (const i of list) {
					const t = tile(i);
					if (!t) return null;
					if (!t.classList.contains("on")) return { el: t, todo: T("点{0}{1}", q(nameOf(i)), last || T("。")) };
				}
				return confirm();
			};
			if (st.free && p.kind === "take_prize") { const g = box.querySelector(".prize-pick"); return g ? { el: g, todo: T("点一张奖赏卡。") } : { wait: true }; }
			switch (p.kind) {
				case "setup_active": return pickAll([e[2]], function (i) { return p.cards[i].name; });
				case "setup_bench": return e[2].length ? pickAll(e[2], function (i) { return p.cards[i].name; }) : confirm();
				case "send_out": return pickAll([e[2]], function (i) { return p.slots[i].top.name; });
				case "retreat_bench": { const t = tile(e[2]); return t ? { el: t, todo: T("点{0}，换它上场。", q(p.slots[e[2]].top.name)) } : null; }
				case "retreat_energy": return pickAll(e[2] || [], function (i) { return p.energies[i].name; });
				case "take_prize": { const b = box.querySelectorAll(".prize-btn")[e[2]]; return b && !b.classList.contains("gone") ? { el: b, todo: T("点亮着的那张奖赏卡。") } : null; }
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
			if (a.kind === "attack") { b = act("attack:" + a.attackIndex); todo = T("点{0}右边的「使用招式」。", q(core.zhText(String(a.name || "")))); }
			else if (a.kind === "granted_attack") { b = act("granted"); todo = T("点「使用招式」。"); }
			else if (a.kind === "retreat") { b = act("retreat"); todo = T("点「撤退」。"); }
			else if (a.kind === "use_ability") { b = act("ability:" + a.abilityIndex); todo = T("点特性右边的「使用」。"); }
			else if (a.kind === "use_stadium_effect") { b = act("stadium"); todo = T("点「使用竞技场的效果」。"); }
			else if (a.kind === "end_turn" && sheet.classList.contains("sheet-confirm")) { b = sheet.querySelector(".sheet-foot .btn-primary"); todo = T("点「结束回合」。"); }
			return b ? { el: b, todo: todo } : closeTap(sheet);
		}
		const handCard = function () { const c = document.querySelector('.hand-card[data-card="' + a.cardId + '"]'); return c ? { el: c, todo: T("点手牌里的{0}。", q(cardName)) } : { wait: true }; };
		const slotEl = function () { return document.querySelector('.b-me [data-slot="' + a.slotKey + '"]'); };
		const selected = P.sel && P.sel.id === a.cardId;
		switch (a.kind) {
			case "attach_energy": case "attach_tool": case "evolve": {
				if (!selected) return handCard();
				const s = slotEl();
				return s ? { el: s, todo: T("再点{0}亮着的{1}。", active ? T("战斗场上") : T("备战区里"), q(slotName)) } : { wait: true };
			}
			case "play_basic_to_bench": case "play_trainer": case "play_stadium": {
				if (!selected) return handCard();
				const b = document.querySelector('.b-selbar [data-act="' + a.kind + '"]');
				return b ? { el: b, todo: T("点「{0}」。", b.textContent.trim()) } : { wait: true };
			}
			case "attack": case "granted_attack": { const b = document.querySelector('.bar-btns [data-act="attacks"]'); return b ? { el: b, todo: T("点下面的「招式」。") } : { wait: true }; }
			case "retreat": case "use_ability": { const s = slotEl(); return s ? { el: s, todo: T("点{0}的{1}。", active ? T("战斗场上") : T("备战区里"), q(slotName)) } : { wait: true }; }
			case "end_turn": { const b = document.querySelector(".bar-btns .btn-end"); return b ? { el: b, todo: T("点「结束回合」。") } : { wait: true }; }
			case "use_stadium_effect": { const b = document.querySelector(".b-opp .stadium"); return b ? { el: b, todo: T("点竞技场。") } : { wait: true }; }
		}
		return null;
	}

	// ------------------------------------------------------------ pages
	// pg: { t, at, pos }; o: { key, title, prog, back, next: label, onNext, P }
	function showPage(pg, o) {
		const el = dom();
		el.root.hidden = false;
		const buttons = [];
		if (o.back) buttons.push({ id: "back", label: T("上一步"), onClick: o.back });
		buttons.push({ id: "next", label: o.next || T("下一步"), primary: true, onClick: o.onNext });
		fill({ key: o.key, kind: "page", title: o.title, prog: o.prog, text: pg.t, buttons: buttons });
		el.pill.hidden = pg.at !== "coach";
		if (pg.at === "coach") placePill(o.P);
		const els = spot(pg.at, o.P).filter(Boolean);
		if (els.length && TS.revealFor !== o.key) { TS.revealFor = o.key; reveal(els[0]); }
		layout({ els: els, pos: pg.pos, dim: true });
		TS.block = "page"; TS.allowEl = null;
	}
	function placePill(P) {
		const el = dom();
		if (!P || !P.els || !P.els.myActive || !P.els.board) { el.pill.hidden = true; return; }
		const row = P.els.myActive.getBoundingClientRect(), board = P.els.board.getBoundingClientRect();
		el.pill.style.right = Math.round(window.innerWidth - board.right + 8) + "px";
		el.pill.style.top = Math.round(row.top + row.height / 2 - 20) + "px";
	}

	// ------------------------------------------------------------ the loop
	function tick() { if (!TS.raf) TS.raf = requestAnimationFrame(function () { TS.raf = 0; sync(); }); }
	function sync() {
		const P = lessonOn();
		if (!P || !P.mounted || !P.els || P.match.error) { stop(); return; }
		if (!TS.timer) TS.timer = setInterval(sync, 160);
		const own = document.querySelector("#layer .sheet-coach:not(.out)");       // one of the coach's own sheets is open: it has the floor
		if (own) { hideAll(); return; }
		// a phone held sideways shows no table ("turn your phone"): nothing to point at, and while the coach leads nothing to tap
		if (P.els.board.offsetParent === null || getComputedStyle(P.els.board).visibility === "hidden") { hideAll(); if (TS.mode === "guide") { TS.el.root.hidden = false; TS.block = "watch"; } return; }
		// while anything on the table is still moving the coach waits: what it would point at may not be in its place yet
		const fx = App.fxState(), busy = fx.busy || fx.active;
		if (TS.mode === "guide") guide(P, busy); else free(P, busy);
	}
	// where the part the player plays alone begins: never after what has been played since, never before it began
	function freeFrom(m) { return Math.min(TS.freeAt == null ? m.journal.length : TS.freeAt, m.journal.length); }
	function letGo() { const P = lessonOn(); TS.freeAt = P ? P.match.journal.length : 0; }
	function derail(why) {
		letGo();
		TS.mode = "free"; TS.page = 0; TS.notice = why || "table";
		remember();
		TS.view = "";
		sync();
	}
	function finishGuide(byChoice) {
		letGo();
		TS.mode = "free"; TS.page = 0;
		core.setTutor({ done: core.tutor().done || Date.now() });
		remember();
		TS.view = "";
		if (byChoice) TS.notice = "skip";
		sync();
	}
	function guide(P, busy) {
		const m = P.match, el = dom(), k = m.journal.length;
		if (followed(m.journal) < Math.min(k, STEPS_N)) { derail("inputs"); return; }
		if (TS.stepAt !== k) { TS.stepAt = k; TS.page = 0; }                     // a new input was made: its pages start at the first
		const waiting = P.pend && (P.pend.type === "prompt" || P.pend.type === "main");
		el.root.hidden = false;
		if (!waiting || busy) {
			el.ring.hidden = true; el.dim.hidden = true; el.pill.hidden = true; TS.allowEl = null;
			if (P.pend && P.pend.type === "ai" && P.snap && P.snap.phase !== "SETUP") {
				fill({ key: "watch", kind: "watch", title: T("对手的回合"), text: T("看看它做了什么。点一下牌桌，可以跳过正在播的动画。") });
				layout({ els: [], pos: "bottom" });
				TS.block = "watch";
			} else { el.card.hidden = true; TS.view = ""; TS.block = "watch"; }
			return;
		}
		// the table has to be the one the lesson was written for
		const fpKey = k + ":" + (m.logCount || 0) + ":" + P.pend.type;
		if (TS.fpKey !== fpKey) { TS.fpKey = fpKey; TS.fpOk = k >= STEPS_N || fingerprint(m.snapshot()) === LESSON.steps[k].fp; }
		if (!TS.fpOk) { derail("table"); return; }
		if (k >= STEPS_N) {
			// every recorded input has been made: closing words at the start of the player's next turn
			if (P.pend.type !== "main") { finishGuide(false); return; }
			const pages = LESSON.after;
			if (TS.page >= pages.length) { finishGuide(false); return; }
			const last = TS.page === pages.length - 1;
			showPage(pages[TS.page], { key: "after:" + TS.page, title: T("小结"), prog: (TS.page + 1) + " / " + pages.length, P: P, next: last ? T("开始自己打") : T("下一步"),
				back: TS.page > 0 ? function () { TS.page--; TS.view = ""; remember(); sync(); } : null,
				onNext: function () { TS.page++; TS.view = ""; if (TS.page >= pages.length) finishGuide(false); else { remember(); sync(); } } });
			return;
		}
		const st = LESSON.steps[k];
		const prog = T("第 {0} / {1} 步", k + 1, STEPS_N);
		// a step that answers a choice explains it with the choice on screen
		if (st.entry[0] === "p" && !(P.promptSheet && !P.promptSheet.closed && settled(P.promptSheet.el))) { el.card.hidden = true; el.ring.hidden = true; el.dim.hidden = true; TS.view = ""; TS.block = "watch"; return; }
		if (TS.page < st.pages.length) {
			showPage(st.pages[TS.page], { key: "page:" + k + ":" + TS.page, title: st.title, prog: prog, P: P,
				back: TS.page > 0 ? function () { TS.page--; TS.view = ""; remember(); sync(); } : null,
				onNext: function () { TS.page++; TS.view = ""; remember(); sync(); } });
			return;
		}
		const tap = nextTap(P, st);
		if (!tap) { derail("tap"); return; }
		if (tap.wait || (tap.el && !settled(tap.el.closest ? tap.el.closest(".sheet-wrap") : null))) {
			if (++TS.lost > 40) { derail("lost"); return; }                    // about six seconds without finding what to tap
			el.ring.hidden = true; el.dim.hidden = true; TS.allowEl = null; TS.block = "watch";
			el.root.classList.add("is-wait");                                 // the instruction on screen is about to change
			return;
		}
		TS.lost = 0;
		el.root.classList.remove("is-wait");
		fill({ key: "tap:" + k + ":" + tap.todo, kind: "tap", title: st.title, prog: prog, text: st.why, todo: tap.todo });
		el.pill.hidden = true;
		const rk = "tap:" + k + ":" + tap.todo;
		if (TS.revealFor !== rk) { TS.revealFor = rk; reveal(tap.el); }
		layout({ els: [tap.el] });
		TS.block = "tap"; TS.allowEl = tap.el;
	}
	// a sheet slides in: what is in it has its place only once that is over
	function settled(sheet) {
		if (!sheet) return true;
		if (TS.sheetAt !== sheet) { TS.sheetAt = sheet; TS.sheetSince = Date.now(); }
		return sheet.classList.contains("in") && Date.now() - TS.sheetSince >= 300;
	}

	// ------------------------------------------------------------ after the guided part
	const TIPS = {
		send_out: { t: T("你的战斗宝可梦*昏厥*了，对手拿走了 1 张奖赏卡（倒下的是宝可梦ex 的话是 2 张）。\n从备战区选 1 只上场接替。"), pos: "top" },
		retreat_energy: { t: T("撤退要弃掉能量：选出要弃的那几张，数量正好够撤退费用，再点下面的按钮。"), pos: "top" },
		effect: { t: T("这是一张卡的效果要你做选择：按面板上写的选好，再点下面的按钮。\n不认识的卡，点它的「i」标记看详情；想先看看场面，点面板上的「看牌桌」。"), pos: "top" },
		status: { t: T("战斗宝可梦身上出现了*特殊状态*（卡角上的小标记）。\n中毒、灼伤、睡眠、麻痹、混乱各有各的效果，「规则速查」里都有。") },
		bench: { t: T("你的备战区是空的。战斗宝可梦倒下而没有宝可梦接替，就直接输了：手里有基础宝可梦，先放一只到备战区。"), at: "myBench" }
	};
	const NOTICE = {
		skip: T("好，接下来你自己打。\n不知道该做什么，点牌桌右边的*教练*；规则记不清，左上角菜单里有*规则速查*。"),
		table: T("这一局的局面和教案上写的不一样了，教练不再一步一步带着走。\n接下来自己把这一局打完；不知道该做什么，点牌桌右边的*教练*。")
	};
	function dueTip(P) {
		const seen = function (id) { return TS.tips.indexOf(id) >= 0; };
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
			if (TS.notice) {
				const text = NOTICE[TS.notice] || NOTICE.table;
				showPage({ t: text, at: "coach" }, { key: "notice:" + TS.notice, title: T("新手教学"), P: P, next: T("知道了"), onNext: function () { TS.notice = ""; TS.view = ""; remember(); sync(); } });
				return;
			}
			const id = dueTip(P);
			if (id) {
				showPage(TIPS[id], { key: "tip:" + id, title: T("教练"), P: P, next: T("知道了"), onNext: function () { TS.tips.push(id); TS.view = ""; remember(); sync(); } });
				return;
			}
		}
		el.card.hidden = true; el.ring.hidden = true; el.dim.hidden = true; TS.view = ""; TS.block = ""; TS.allowEl = null;
		const sheet = document.querySelector("#layer .sheet-wrap:not(.out):not(.min), #layer .insp:not(.out)");
		el.pill.hidden = !!sheet;
		if (!sheet) placePill(P);
	}

	// is this where the coach wants the tap? (asked at the moment of the tap: the table may have been drawn afresh
	// since the ring was put up, and what is lit would then be a new element)
	function allowed(t) {
		if (TS.allowEl && TS.allowEl.isConnected !== false && TS.allowEl.contains(t)) return true;
		const P = lessonOn();
		if (!P || TS.mode !== "guide") return false;
		const st = LESSON.steps[P.match.journal.length];
		if (!st || TS.page < st.pages.length) return false;
		const tap = nextTap(P, st);
		return !!(tap && tap.el && tap.el.contains(t));
	}
	// While the coach leads, a tap goes through only where the coach says so. (Capturing on the document: this runs
	// before anything on the page hears of the tap.)
	document.addEventListener("click", function (ev) {
		if (!TS.block || !TS.el || TS.el.root.hidden) return;
		const t = ev.target;
		if (!t || !t.closest) return;
		if (TS.el.root.contains(t) || t.closest(".sheet-coach")) return;                      // the coach's own buttons and sheets
		if (!t.closest("#app") && !t.closest("#layer")) return;                               // e.g. the notice that a new version is ready
		const swallow = function () { ev.stopPropagation(); ev.preventDefault(); };
		if (App.fxSkip && App.fxSkip()) { swallow(); tick(); return; }                        // while something is being shown, a tap only ends the showing
		if (TS.block === "tap" && allowed(t)) { setTimeout(sync, 0); setTimeout(sync, 60); return; }
		swallow();
		if (TS.block !== "watch") nudge();
	}, true);
	window.addEventListener("resize", function () { if (TS.el && !TS.el.root.hidden) { TS.view = ""; tick(); } });

	// ------------------------------------------------------------ sheets of the coach
	function openCoach() {
		const P = lessonOn();
		if (!P) return;
		hideAll();
		const adv = advise(P.match, lib(), P.pend || P.match.pending());
		const list = h("ul", { class: "advice" });
		for (const ln of adv.lines) list.appendChild(h("li", { class: "advice-" + ln.k + (ln.done ? " done" : "") , text: ln.t }));
		const sub = adv.state === "main" ? T("轮到你 · 这个回合可以做的事") : (adv.state === "prompt" ? T("现在要你做一个选择") : T("对手的回合"));
		App.sheet({ title: T("教练"), sub: sub, className: "sheet-coach sheet-advice", body: [list, adv.state === "main" ? h("p", { class: "muted small", text: T("顺序不固定，但招式要放在最后。能用的手牌上方有一道橙色短线。") }) : null],
			buttons: [{ label: T("规则速查"), kind: "plain", onClick: function (s) { s.close(); App.rules(); } }, { label: T("知道了"), kind: "primary", grow: true, onClick: function (s) { s.close(); } }], onClose: function () { setTimeout(tick, 200); } });
	}
	function lessonMenu() {
		const P = lessonOn();
		const leading = TS.mode === "guide";
		hideAll();
		const s = App.sheet({ title: T("新手教学"), sub: leading ? T("教练正带着走") : T("自己打的部分"), className: "sheet-coach", onClose: function () { setTimeout(tick, 200); }, body: h("div", { class: "menu" },
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "rules", onclick: function () { s.close(); App.rules(); } }, icon("book"), T("规则速查")),
			leading ? h("button", { type: "button", class: "btn btn-plain", "data-coach": "skip", onclick: function () { s.close(); finishGuide(true); } }, icon("play"), T("不用带了，我自己打")) : null,
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "leave", onclick: function () { s.close(); App.go(""); } }, icon("home"), T("暂时离开（教学进度会留着）")),
			h("button", { type: "button", class: "btn btn-plain", "data-coach": "again", onclick: function () { s.close(); start(true); } }, icon("swap"), T("从头再来")),
			P ? h("button", { type: "button", class: "btn btn-danger", "data-coach": "quit", onclick: function () { s.close(); quit(); } }, icon("flag"), T("退出教学")) : null) });
	}
	function quit() {
		let answered = false;
		hideAll();
		App.sheet({ title: T("退出教学"), className: "sheet-confirm sheet-coach", body: h("p", { class: "confirm-text", text: T("退出以后这一局就不留了，也不记战绩。以后想上，可以从头再来。") }),
			buttons: [{ label: T("接着上"), kind: "plain", onClick: function (s) { answered = true; s.close(); } },
				{ label: T("退出教学"), kind: "danger", grow: true, onClick: function (s) { answered = true; s.close(); drop(); App.battleEnd(true); App.go(""); } }],
			onClose: function () { if (!answered) setTimeout(tick, 200); } });
	}
	function drop() { core.setTutor({ cur: null }); stop(); }

	// the lesson's match is over: no record is written, no colour lit
	function over(m, res) {
		stop();
		core.setTutor({ cur: null, done: core.tutor().done || Date.now() });
		const again = { playerDeck: MATCH.playerDeck, aiDeck: MATCH.aiDeck, first: "coin", level: 1 };
		App.sheet({ title: res.win ? T("教学对局 · 你赢了") : T("教学对局 · 这局输了"), sub: T("{0} · 共 {1} 回合", App.zhResult(res.win, res.reason), res.turns), closable: false, modal: true, peek: true, pillLabel: T("回到结算"),
			className: "sheet-over sheet-coach " + (res.win ? "win" : "lose"),
			body: h("div", { class: "over" }, h("div", { class: "over-mark", text: res.win ? T("胜") : T("负") }),
				h("p", { text: res.win ? T("打得不错。") : T("输了也没关系，教学对局本来就是用来试的。") }),
				h("p", { class: "muted small", text: T("教学对局不记战绩，也不点亮颜色。") }),
				h("p", { text: T("接下来可以用同一副卡组，对最容易的「白」档电脑正式打一局。") })),
			buttons: [
				{ label: T("回首页"), kind: "plain", onClick: function (s) { s.close(); App.battleEnd(true); App.go(""); } },
				{ label: T("再上一遍"), kind: "plain", onClick: function (s) { s.close(); start(true); } },
				{ label: T("正式打一局"), kind: "primary", grow: true, onClick: function (s) { s.close(); App.battleEnd(true); App.startMatch(again); } }
			] });
	}

	// ------------------------------------------------------------ starting and coming back
	function start(fresh) {
		const P = lessonOn();
		if (!fresh && P) { App.go("battle"); return; }
		const saved = fresh ? null : core.tutor().cur;
		const journal = saved && saved.journal.length ? saved.journal : null;
		const note = journal ? App.toast(T("正在回到教学…"), 20000) : null;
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
				App.toast(T("教学没能开始：{0}", String(e && e.message ? e.message : e).slice(0, 80)), 3500, "bad");
				App.render();
				return;
			}
			if (note) note.remove();
			if (!complete) { App.battleEnd(true); core.setTutor({ cur: null }); App.toast(T("上次的进度接不上了，从头开始"), 3000); start(true); return; }
			TS.mode = saved ? saved.mode : "guide"; TS.page = saved ? saved.page : 0; TS.stepAt = journal ? journal.length : 0; TS.tips = saved ? saved.tips.slice() : []; TS.notice = "";
			TS.freeAt = saved && saved.mode === "free" ? (Number.isInteger(saved.freeAt) ? saved.freeAt : (journal ? journal.length : 0)) : null;
			TS.view = ""; TS.fpKey = ""; TS.fpOk = true; TS.lost = 0; TS.revealFor = ""; TS.sheetAt = null;
			remember();
			tick();
		}, journal ? 60 : 0);
	}
	// where the lesson stands, for the home screen and the settings
	function status() {
		const t = core.tutor(), P = lessonOn();
		const cur = P ? { journal: P.match.journal, mode: TS.mode, freeAt: TS.mode === "free" ? freeFrom(P.match) : null } : t.cur;
		return { done: t.done, skip: t.skip, going: !!cur, guided: cur ? cur.mode === "guide" : false, step: cur ? Math.min(cur.journal.length, STEPS_N) : 0, steps: STEPS_N,
			freeAt: cur && cur.mode === "free" && Number.isInteger(cur.freeAt) ? cur.freeAt : null };
	}
	// called by the table after every input of the player
	function save(m) {
		if (m && TS.stepAt !== m.journal.length) { TS.stepAt = m.journal.length; TS.page = 0; }
		remember();
	}
	// (what can be done right now, for any match on the table: battle.js shows it under "this turn")
	App.tutor = { start: start, quit: quit, drop: drop, over: over, save: save, tick: tick, status: status, advice: function (m, pend) { return advise(m, lib(), pend); },
		reset: function () { App.battleEnd(true); stop(); },
		// for the tests: what the coach is doing, and "look at the table again now"
		state: function () { return { mode: TS.mode, page: TS.page, block: TS.block, view: TS.view, tips: TS.tips.slice(), notice: TS.notice }; },
		recheck: function () { TS.fpKey = ""; TS.view = ""; sync(); } };

	// the card on the home screen ("first": for somebody who has never played here) and in the settings
	App.tutorCard = function (where, redraw) {
		const st = status();
		const first = where === "first";
		const sec = h("section", { class: "panel tutor-card" + (first ? " panel-accent" : "") });
		let text = T("没打过宝可梦卡牌也没关系：教练带着你打一局，每一步都告诉你点哪里、为什么。带着走完开局和头两个回合，后面你自己打完。");
		if (st.going) text = st.guided ? T("教学上到一半：第 {0} / {1} 步。", Math.min(st.step + 1, st.steps), st.steps) : T("带着走的部分已经上完，那一局还没打完。");
		else if (st.done) text = T("已经上过了。想复习可以再上一遍；规则随时能在「规则速查」里翻。");
		sec.appendChild(h("h2", { class: "tutor-title" }, icon("cap"), first ? T("第一次来？先上新手教学") : T("新手教学")));
		sec.appendChild(h("p", { class: "muted", text: text }));
		const row = h("div", { class: "btn-row" });
		if (st.going) {
			row.appendChild(h("button", { type: "button", class: "btn btn-primary", "data-tutor": "resume", onclick: function () { start(false); } }, icon("play"), T("继续教学")));
			row.appendChild(h("button", { type: "button", class: "btn btn-ghost", "data-tutor": "restart", onclick: function () { start(true); } }, T("从头再来")));
		// (filled where the lesson is the first thing to do: for somebody new, and on the settings page; on the home page
		// of somebody who has played it stands quietly among the other ways in)
		} else row.appendChild(h("button", { type: "button", class: "btn " + (first || (where !== "home" && !st.done) ? "btn-primary" : "btn-plain"), "data-tutor": "start", onclick: function () { start(true); } }, icon("play"), st.done ? T("再上一遍") : T("开始教学")));
		row.appendChild(h("button", { type: "button", class: "btn btn-plain", "data-tutor": "rules", onclick: function () { App.rules(); } }, icon("book"), T("规则速查")));
		if (first) row.appendChild(h("button", { type: "button", class: "btn btn-ghost", "data-tutor": "later", onclick: function () { core.setTutor({ skip: true }); if (redraw) redraw(); } }, T("以后再说")));
		sec.appendChild(row);
		return sec;
	};

	// ------------------------------------------------------------ the rules at a glance
	function figTable() {
		const box = function (cls, label) { return h("i", { class: "ft-box " + cls }, label ? h("span", { text: label }) : null); };
		const bench = function () { const r = h("div", { class: "ft-row" }); for (let i = 0; i < 5; i++) r.appendChild(box("ft-s")); r.appendChild(h("em", { text: T("备战区") })); return r; };
		return h("div", { class: "fig fig-table", role: "img", "aria-label": T("牌桌示意图：上面是对手的备战区和战斗场，中间有竞技场，下面是你的战斗场、备战区、奖赏卡、牌库、弃牌区和手牌") },
			h("div", { class: "ft-side" }, h("b", { class: "ft-who", text: T("对手") }), bench(), h("div", { class: "ft-row" }, box("ft-a", T("战斗场")), box("ft-st", T("竞技场")))),
			h("div", { class: "ft-side ft-me" }, h("b", { class: "ft-who", text: T("你") }), h("div", { class: "ft-row" }, box("ft-a", T("战斗场"))), bench(),
				h("div", { class: "ft-row ft-bar" }, box("ft-z", T("奖赏卡 6 张")), box("ft-z", T("牌库")), box("ft-z", T("弃牌区"))), h("div", { class: "ft-row" }, box("ft-hand", T("手牌")))));
	}
	function figTurn() {
		const step = function (n, title, sub) { return h("div", { class: "fu-step" }, h("b", { text: n }), h("span", { text: title }), sub ? h("small", { text: sub }) : null); };
		return h("div", { class: "fig fig-turn" }, step("①", T("抽 1 张牌")), h("i", { class: "fu-arrow", "aria-hidden": "true" }),
			step("②", T("做准备"), T("放宝可梦 · 进化 · 贴能量 · 训练家卡 · 撤退 · 特性")), h("i", { class: "fu-arrow", "aria-hidden": "true" }), step("③", T("使用招式"), T("回合结束")));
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
			c.evolves_from ? h("div", { class: "fc-from", text: T("由 {0} 进化", c.evolves_from) }) : null);
		(c.attacks || []).forEach(function (at, i) {
			card.appendChild(h("div", { class: "fc-at" }, i === 0 ? n("4") : h("b", { class: "fc-n fc-n0" }), App.cost(at.cost, "sm"), h("span", { class: "fc-at-name", text: at.name }), h("span", { class: "fc-at-dmg", text: at.damage || "" })));
		});
		const rc = Number(c.retreat_cost) || 0;
		card.appendChild(h("div", { class: "fc-foot" }, n("5"),
			h("span", null, T("弱点 "), c.weakness_energy ? [App.energy(c.weakness_energy, "sm"), " " + (c.weakness_value || "")] : "—"),
			h("span", null, T("抗性 "), c.resistance_energy ? [App.energy(c.resistance_energy, "sm"), " " + (c.resistance_value || "")] : "—"),
			h("span", null, T("撤退 "), rc ? App.cost("C".repeat(rc), "sm") : "0")));
		const key = h("div", { class: "fc-key" });
		[["1", T("阶段")], ["2", "HP"], ["3", T("属性")], ["4", T("招式：能量 · 名字 · 伤害")], ["5", T("弱点 · 抗性 · 撤退费用")]].forEach(function (k) { key.appendChild(h("span", null, n(k[0]), k[1])); });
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
		const sheet = App.sheet({ title: T("规则速查"), sub: T("够打完一局的规则，都在这一页"), className: "sheet-tall sheet-rules sheet-coach", body: body, onClose: function () { setTimeout(tick, 200); } });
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
