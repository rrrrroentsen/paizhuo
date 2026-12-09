// 牌桌 · wording: Chinese for the prompt titles that the engine still has in English, cost codes inside
// engine messages, and end-of-game reasons.
(function () {
"use strict";
const App = window.App;
const T = [
	["You may return this Pokemon to your hand", "可以把这只宝可梦放回手牌"],
	["Choose a new Active Pokemon", "选择新的战斗宝可梦"],
	["Choose 1 of your opponent's Pokemon", "选择对手的1只宝可梦"],
	["Choose an Energy attached to the opponent Active Pokemon to discard", "选择对手战斗宝可梦身上的1个能量放入弃牌区"],
	["Look at the top card of your deck. You may discard it.", "查看自己牌库顶的1张卡，可以把它放入弃牌区"],
	["Choose up to %d matching Energy from your discard pile", "从自己的弃牌区选择最多%1张符合条件的能量"],
	["Choose up to %d Darkness Pokemon to evolve", "选择最多%1只恶属性宝可梦进化"],
	["Choose %d opposing Pokemon to put %d damage counters on", "选择对手的%1只宝可梦，各放置%2个伤害指示物"],
	["Choose an opposing Benched Pokemon", "选择对手的1只备战宝可梦"],
	["Look at the opponent's hand and choose a card to put on the bottom of their deck", "查看对手的手牌，选择1张放到对手牌库底"],
	["Choose %d opposing Pokemon", "选择对手的%1只宝可梦"],
	["Choose %d Energy attached to this Pokemon to discard", "选择这只宝可梦身上的%1个能量放入弃牌区"],
	["Reveal the top %d opponent deck cards; you may use an attack from a Pokemon found there", "翻开对手牌库顶的%1张卡，可以使用其中宝可梦的1个招式"],
	["Choose 2 cards from your hand to discard", "选择2张手牌放入弃牌区"],
	["Choose up to %d Arven's Sandwich cards from your discard pile", "从弃牌区选择最多%1张「派帕的三明治」"],
	["Choose an opponent's Benched Pokemon to switch into the Active Spot", "选择对手的1只备战宝可梦，换到战斗场"],
	["Choose up to %d cards from your discard pile to shuffle into your deck", "从弃牌区选择最多%1张卡洗回牌库"],
	["Choose 1 facedown opponent Prize card without looking at its face", "不看正面，选择对手的1张反面朝上的奖赏卡"],
	["Choose 1 opponent hand card without looking at its face", "不看正面，选择对手的1张手牌"],
	["Look at the selected cards. Swap them?", "查看选中的卡。要交换吗？"],
	["Coin result: heads. Choose an opponent's Pokemon for 2 damage counters", "投币结果：正面。选择对手的1只宝可梦，放置2个伤害指示物"],
	["Choose a matching named Pokemon from your deck", "从牌库选择1只同名的宝可梦"],
	["Choose an evolution for each selected Pokemon", "为选中的每只宝可梦选择进化卡"],
	["Choose up to %d Basic Hop's Pokemon to put on your Bench", "选择最多%1只「赫普的」基础宝可梦放到备战区"],
	["Coin result: %s. Choose 1 %s Team Rocket Pokemon", "投币结果：%1。选择1只%2火箭队的宝可梦"],
	["Choose 1 Team Rocket Supporter", "选择1张火箭队的支援者"],
	["Choose a damaged Pokemon to heal 60, then discard 1 Energy attached to it", "选择1只受伤的宝可梦回复60点HP，然后弃掉它身上的1个能量"],
	["Choose 1 damaged Benched Team Rocket's Pokemon", "选择1只受伤的备战区火箭队的宝可梦"],
	["Look at the opponent's hand", "查看对手的手牌"],
	["Choose any number of Basic Pokemon to put on the opponent's Bench", "选择任意数量的基础宝可梦放到对手的备战区"],
	["Arrange the top cards of the opponent's deck in any order (first selected is the top card)", "把对手牌库顶的卡按任意顺序排好（先选的在最上面）"],
	["Choose a damaged Team Rocket's Pokemon", "选择1只受伤的火箭队的宝可梦"],
	["Choose another one of your Pokemon", "选择自己的另1只宝可梦"],
	["Choose 1 opposing Benched Pokemon to switch into the Active Spot", "选择对手的1只备战宝可梦换到战斗场"],
	["Choose up to 2 Basic Steven's Pokemon to put on your Bench", "选择最多2只「大吾的」基础宝可梦放到备战区"],
	["Choose any number of Basic Lillie's Pokemon to put on your Bench", "选择任意数量的「莉莉艾的」基础宝可梦放到备战区"],
	["Recover Pokemon from discard", "从弃牌区回收宝可梦"],
	["Choose a Pokemon to heal", "选择要回复的宝可梦"],
	["Choose Benched targets", "选择备战区的目标"],
	["Choose Energy to return", "选择要放回的能量"],
	["Choose Benched Pokemon to shuffle into deck", "选择要洗回牌库的备战宝可梦"],
	["Choose up to 3 opposing Pokemon", "选择对手最多3只宝可梦"],
	["Choose an evolution card", "选择1张进化卡"],
	["Choose up to %d Basic Energy cards", "选择最多%1张基本能量"],
	["Choose up to 2 Trainer cards", "选择最多2张训练家卡"],
	["Choose up to 3 Colorless Pokemon", "选择最多3只无色宝可梦"],
	["Attach Basic Energy from hand", "从手牌附着基本能量"],
	["Attach Energy and heal", "附着能量并回复"],
	["Attach Metal Energy from discard", "从弃牌区附着钢能量"],
	["Choose up to %d Energy cards from your discard pile", "从弃牌区选择最多%1张能量"],
	["Choose 1 of your Pokemon to attach the Energy to", "选择自己的1只宝可梦附着能量"],
	["Choose up to %d Basic Fighting Energy from your hand", "从手牌选择最多%1张基本斗能量"],
	["Choose 1 Basic Energy to move to another of your Pokemon", "选择1个基本能量，转移到自己的另1只宝可梦身上"],
	["Choose up to %d matching cards from your deck", "从牌库选择最多%1张符合条件的卡"],
	["Choose 1 of your opponent's Pokemon to place 2 damage counters on", "选择对手的1只宝可梦，放置2个伤害指示物"],
	["Choose 1 opponent Pokemon", "选择对手的1只宝可梦"],
	["Choose %d attached Energy to discard", "选择%1个附着的能量放入弃牌区"],
	["Draw cards until you have %d cards in hand?", "要抽卡到手牌有%1张吗？"],
	["Select attached Energy to move", "选择要转移的能量"],
	["Select a Benched Pokemon to receive Energy", "选择接收能量的备战宝可梦"],
	["Choose 1 random opponent hand card to reveal and shuffle into their deck", "随机选择对手的1张手牌，公开后洗回对手牌库"],
	["Choose 1 opponent hand card without looking", "不看正面，选择对手的1张手牌"],
	["Return this Pokemon and all attached cards to your hand?", "把这只宝可梦和身上所有的卡放回手牌？"],
	["Choose a Trainer card from your discard pile", "从弃牌区选择1张训练家卡"],
	["Discard up to 2 Metal Energy from this Pokemon", "从这只宝可梦身上弃掉最多2个钢能量"],
	["Choose up to %d %s to put onto your Bench", "选择最多%1只%2放到备战区"],
	["Choose %d opponent Benched Pokemon", "选择对手的%1只备战宝可梦"],
	["Choose any number of Pokemon from the top %d cards to put onto your Bench", "从牌库顶的%1张卡中选择任意数量的宝可梦放到备战区"],
	["View opponent hand", "查看对手的手牌"],
	["Choose one of your Pokemon to heal", "选择自己的1只宝可梦回复"],
	["Choose a Pokemon from your discard pile", "从弃牌区选择1只宝可梦"],
	["Choose 1 Supporter from your opponent's discard pile", "从对手的弃牌区选择1张支援者"],
	["Choose 1 card from your hand to discard", "选择1张手牌放入弃牌区"],
	["Top card: %s", "牌库顶的卡：%1"],
	["Distribute %d damage counters among your opponent's Pokemon", "把%1个伤害指示物分配到对手的宝可梦身上"],
	["Choose up to %d Grass Energy from your Pokemon to discard", "从自己的宝可梦身上选择最多%1个草能量放入弃牌区"],
	["Choose 1 card from your hand to put on top of your deck", "选择1张手牌放到牌库顶"],
	["Choose a Marnie's Pokemon to put into your hand", "选择1只「玛俐的」宝可梦加入手牌"],
	["Choose up to 3 cards to put into your hand", "选择最多3张卡加入手牌"],
	["Powerglass: choose 1 Basic Energy from discard", "力之沙漏：可以从弃牌区选1张基本能量附着"],
	["Choose up to 3 non-Rule Box Evolution Pokemon to put into your hand", "选择最多3只没有规则的进化宝可梦加入手牌"],
	["Choose Brock's Scouting search mode", "选择「小刚的侦察」的检索方式"],
	["Choose up to 2 Basic Pokemon to put into your hand", "选择最多2只基础宝可梦加入手牌"],
	["Choose 1 Evolution Pokemon to put into your hand", "选择1只进化宝可梦加入手牌"],
	["Choose up to %d Grass Pokemon or Basic Grass Energy", "选择最多%1张草属性宝可梦或基本草能量"],
	["Choose %d card(s) to put into your hand", "选择%1张卡加入手牌"],
	["Choose 1 Pokemon with no Retreat Cost to put into your hand", "选择1只撤退费用为0的宝可梦加入手牌"],
	["Choose up to 2 Supporter cards from your discard pile", "从弃牌区选择最多2张支援者"],
	["Choose 1 Basic Energy in discard and 1 Benched N's Pokemon", "选择弃牌区的1张基本能量和1只备战区的「N的」宝可梦"],
	["Choose 1 non-Rule Box Pokemon to put into your hand", "选择1只没有规则的宝可梦加入手牌"],
	["Opponent hand card %d", "对手手牌 第%1张"],
	["Prize card %d", "奖赏卡 第%1张"],
];
const WORDS = { heads: "正面", tails: "反面", Heads: "正面", Tails: "反面", Basic: "基础", Evolution: "进化", "Stage 1": "1阶进化", "Stage 2": "2阶进化", "Basic Pokemon": "基础宝可梦", Yes: "是", No: "否", Skip: "跳过", Done: "完成", Continue: "继续", Cancel: "取消" };
const exact = new Map(), patterns = [];
for (const [en, zh] of T) {
	if (en.indexOf("%") < 0) { exact.set(en, zh); continue; }
	const re = new RegExp("^" + en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%d/g, "(\\d+)").replace(/%s/g, "(.+?)") + "$");
	patterns.push([re, zh]);
}
const ENERGY = { G: "草", R: "火", W: "水", L: "雷", P: "超", F: "斗", D: "恶", M: "钢", Y: "妖", N: "龙", C: "无" };
// titles and option labels of prompts
App.zhPrompt = function (text) {
	const s = String(text == null ? "" : text).trim();
	if (!s || /[\u4e00-\u9fff]/.test(s)) return s;
	if (exact.has(s)) return exact.get(s);
	if (Object.prototype.hasOwnProperty.call(WORDS, s)) return WORDS[s];
	for (const [re, zh] of patterns) {
		const m = re.exec(s);
		if (m) return zh.replace(/%(\d)/g, function (_, i) { const v = m[Number(i)]; return Object.prototype.hasOwnProperty.call(WORDS, v) ? WORDS[v] : v; });
	}
	return s;
};
// the four lines of the match record that the engine writes in English
const LINES = [
	[/^(.+?) keeps (.+?) from being Knocked Out$/, function (m) { return m[2] + " 没有昏厥" + (m[1] === "Knockout prevention" ? "" : "（" + m[1] + "）"); }],
	[/^(.+?) prevents the opponent from taking Prize cards$/, function (m) { return m[1] + " 昏厥时对手不能拿奖赏卡"; }],
	[/^Player (\d) effect deals (\d+) damage to (.+)$/, function (m) { return "玩家" + m[1] + "的效果对 " + m[3] + " 造成 " + m[2] + " 点伤害"; }],
	[/^(.+?) attached (.+?) to (.+)$/, function (m) { return m[1] + " 将 " + m[2] + " 附着到 " + m[3]; }],
];
// engine messages: "[CC]" style cost codes become energy names, seat numbers become 你 / 对手
App.zhMsg = function (text) {
	let t = String(text == null ? "" : text);
	if (/^[A-Za-z]|[a-z]{4} [a-z]/.test(t)) for (const [re, make] of LINES) { const m = re.exec(t); if (m) { t = make(m); break; } }
	return t
		.replace(/\[([GRWLPFDMYNC]{1,8})\]/g, function (_, codes) { return "【" + codes.split("").map((c) => ENERGY[c] || c).join("") + "】"; })
		.replace(/玩家1/g, "你").replace(/玩家2/g, "对手").replace(/deck_out/g, "牌库抽完");
};
// why the game ended, from the human player's side
App.zhResult = function (win, reason) {
	const r = String(reason || "");
	if (r === "拿完奖赏卡") return win ? "你拿完了全部奖赏卡" : "对手拿完了全部奖赏卡";
	if (r === "对手无宝可梦" || r === "对手无宝可梦可派出") return win ? "对手场上没有宝可梦可以上场了" : "你场上没有宝可梦可以上场了";
	if (r === "deck_out") return win ? "对手的牌库抽完了" : "你的牌库抽完了";
	return App.zhMsg(r);
};
})();
