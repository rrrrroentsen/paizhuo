// 牌桌 · what the rules engine says, in the language in use.
//
// The engine is never changed: it says what it says in Chinese, and a part of it in English (the titles of choices
// that were written later, a few lines of the match record). What of that reaches the screen goes through here:
//   Chinese            the engine's English comes out in Chinese; its Chinese stays as it is;
//   English, Japanese  both come out in that language.
// What each sentence is in each language is in lang-en.js / lang-ja.js / lang-zh.js under "say" (made from
// data/lang/say by tools/build/build_words.js; tools/lang/engine_text.js finds the sentences in the engine, and
// tools/lang/check.js sees that none is missing). A sentence with values in it ("玩家%d使用 %s") is recognised by
// its fixed parts; a value that is itself a name or a word (a card, an attack, 正面) is put into the language too.
// What is not recognised stays as it came.
//
// The first half needs no page (Node can test it).
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGSay = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const HAN = /[㐀-鿿]/;
// (letters only: the middle dot ・ is in Chinese card names as well - "卡璞・蝶蝶")
const KANA = /[ぁ-ゖァ-ヺー-ヿ]/;
const ENERGY = { G: T("草"), R: T("火"), W: T("水"), L: T("雷"), P: T("超"), F: T("斗"), D: T("恶"), M: T("钢"), Y: T("妖"), N: T("龙"), C: T("无") };
const quote = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
const SEAT_1 = new RegExp(Z("玩家") + "1", "g"), SEAT_2 = new RegExp(Z("玩家") + "2", "g");

// o: { lang, say: { as the engine has it: in this language }, name: function (text) -> the name of a card, an
//      attack or an Ability in this language, or undefined; epoch: function () -> a number that changes when
//      name() begins to answer differently (what was worked out before is then forgotten) }
function create(o) {
	const lang = o.lang || "zh";
	const table = o.say || {};
	const nameOf = o.name || function () { return undefined; };
	const epochOf = o.epoch || null;
	let epoch = epochOf ? epochOf() : 0;
	const exact = new Map(), patterns = [];
	for (const src of Object.keys(table)) {
		if (!/%[ds]/.test(src)) { exact.set(src, table[src]); continue; }
		const kinds = [];
		let fixed = 0;
		const re = new RegExp("^" + src.split(/(%[ds])/).map(function (piece) {
			if (piece === "%d") { kinds.push("d"); return "(-?\\d+)"; }
			if (piece === "%s") { kinds.push("s"); return "([\\s\\S]*?)"; }                       // (a value may be nothing: "最多%d只%s基础宝可梦")
			fixed += piece.length;
			return quote(piece);
		}).join("") + "$");
		patterns.push({ src: src, re: re, out: table[src], kinds: kinds, fixed: fixed });
	}
	// the sentence with the most fixed text is tried first: "Knockout prevention keeps %s ..." before "%s keeps %s ..."
	patterns.sort(function (a, b) { return b.fixed - a.fixed || (a.src < b.src ? -1 : 1); });

	const memo = new Map();
	function keep(text, out) { if (memo.size > 3000) memo.clear(); memo.set(text, out); return out; }
	// a value inside a sentence: a name, a word, several names in a row, or a sentence again
	function part(text, depth) {
		const named = nameOf(text);
		if (named !== undefined) return named;
		if (exact.has(text)) return fill(exact.get(text), null, null, depth);
		if (depth < 4) {
			// several things in a row ("宝可梦「猫头夜鹰」、物品「巢穴球」"): each by itself
			if (/, |、/.test(text)) {
				const each = text.split(/, |、/).map(function (x) { return part(x, depth + 1); });
				return each.join(lang === "en" ? ", " : (lang === "ja" ? Z("、") : (text.indexOf(", ") >= 0 ? ", " : Z("、"))));
			}
			const whole = sentence(text, depth + 1);
			if (whole !== null) return whole;
		}
		const word = lang !== "zh" && HAN.test(text) ? T.known(text) : undefined;           // a word of the interface (火, 备战区)
		return word !== undefined ? word : text;
	}
	function fill(out, m, kinds, depth) {
		if (out.indexOf("{") >= 0 && m) {
			out = out.replace(/\{(\d):([^|{}]*)\|([^{}]*)\}/g, function (x, i, mine, theirs) { return m[Number(i)] === "1" ? mine : theirs; })
				.replace(/\{(\d)\|([^|{}]*)\|([^{}]*)\}/g, function (x, i, one, other) { return Number(m[Number(i)]) === 1 ? one : other; });
		}
		if (m && out.indexOf("%") >= 0) out = out.replace(/%(\d)/g, function (x, i) { i = Number(i); return i >= m.length ? x : (kinds[i - 1] === "d" ? m[i] : part(m[i], depth + 1)); });
		return out;
	}
	// a whole sentence of the engine, or null when it is none that is known
	function sentence(text, depth) {
		if (exact.has(text)) return fill(exact.get(text), null, null, depth);
		for (const p of patterns) {
			const m = p.re.exec(text);
			if (m) return fill(p.out, m, p.kinds, depth).replace(/ {2,}/g, " ");
		}
		return null;
	}
	// A label that was put together from marks and names and is none of the sentences above ("→ 皮卡丘",
	// "Active Spot · 皮卡丘"): the names in it are put into the language one by one. Only names - of cards, attacks
	// and Abilities - and what the engine says: words a player typed (the name of a deck of their own) stay as
	// they are. This is the last resort; a label is better built with T() and the name as a value.
	const MARKS = new RegExp("( " + Z("·") + " | / | " + Z("→") + " |" + Z("→") + " |" + Z("：") + "|: |" + Z("（") + "|" + Z("）") + ")");
	function pieces(text) {
		const bits = text.split(MARKS);
		if (bits.length < 3) return null;
		let changed = false;
		for (let i = 0; i < bits.length; i += 2) {
			const b = bits[i].trim();
			if (!b || !HAN.test(b)) continue;
			const named = nameOf(b), put = named !== undefined ? named : (exact.has(b) ? fill(exact.get(b), null, null, 1) : undefined);
			if (put !== undefined && put !== b) { bits[i] = bits[i].replace(b, put); changed = true; }
		}
		return changed ? bits.join("") : null;
	}
	// the costs the engine writes as letters: [RRC]
	function costs(t) {
		return t.replace(/\[([GRWLPFDMYNC]{1,8})\]/g, function (_, codes) {
			const words = codes.split("").map(function (c) { return ENERGY[c] || c; });
			return lang === "en" ? "[" + words.join(" ") + "]" : Z("【") + words.join("") + Z("】");
		});
	}
	// Anything the engine said (also what stands in another sentence, a name included).
	function any(text) {
		const t = String(text == null ? "" : text);
		if (!t) return t;
		if (epochOf) { const now = epochOf(); if (now !== epoch) { epoch = now; memo.clear(); } }
		if (memo.has(t)) return memo.get(t);
		if (lang === "zh") {
			// only the engine's English is put into Chinese (names in it may be Chinese: "Top card: 巢穴球")
			if (!/[A-Za-z]{2}/.test(t)) return t;
			const hit = sentence(t.trim(), 0);
			return keep(t, hit === null ? t : hit);
		}
		if (lang === "ja" && KANA.test(t)) return keep(t, t);                                // Japanese already
		if (!HAN.test(t) && !/[A-Za-z]{2}/.test(t)) return keep(t, t);
		const inner = t.trim();
		let hit = sentence(inner, 0);
		if (hit === null && HAN.test(inner)) { const kept = T.known(inner); if (kept !== undefined) hit = kept; }   // a sentence of the interface that was kept in Chinese (an old record)
		if (hit === null && HAN.test(inner)) hit = pieces(inner);
		return keep(t, hit === null ? t : (inner === t ? hit : t.replace(inner, hit)));
	}
	// the title of a choice, the label of something that can be chosen
	function prompt(text) {
		const s = String(text == null ? "" : text).trim();
		if (!s) return s;
		const named = lang === "zh" ? undefined : nameOf(s);
		return named !== undefined ? named : any(s);
	}
	// a line of the match record, a reason: seats become 你 / 对手, cost letters the names of the Energy
	function msg(text) {
		let t = String(text == null ? "" : text);
		if (lang === "zh") {
			if (/[A-Za-z]{2}/.test(t)) { const hit = sentence(t, 0); if (hit !== null) t = hit; }
			return costs(t).replace(SEAT_1, T("你")).replace(SEAT_2, T("对手")).replace(/deck_out/g, T("牌库抽完"));
		}
		return costs(any(t));
	}
	// why the match ended, from the player's side
	function result(win, reason) {
		const r = String(reason || "");
		if (r === Z("拿完奖赏卡")) return win ? T("你拿完了全部奖赏卡") : T("对手拿完了全部奖赏卡");
		if (r === Z("对手无宝可梦") || r === Z("对手无宝可梦可派出")) return win ? T("对手场上没有宝可梦可以上场了") : T("你场上没有宝可梦可以上场了");
		if (r === "deck_out") return win ? T("对手的牌库抽完了") : T("你的牌库抽完了");
		if (r === Z("你认输了")) return T("你认输了");                                      // (core.js gives this one, in Chinese like the engine's own)
		return msg(r);
	}
	return { any: any, prompt: prompt, msg: msg, result: result, sentence: sentence, lang: lang, size: exact.size + patterns.length };
}

// ------------------------------------------------------------------ the page
if (typeof window !== "undefined" && window.App) {
	const App = window.App;
	let say = create({ lang: "zh", say: (T.pack && T.pack.say) || {} });
	// the interface calls this when the cards are there (core.js): names come from the cards of the language in use
	App.initSay = function (core) {
		say = create({ lang: core.cardLang, say: (T.pack && T.pack.say) || {}, name: core.cardLang === "zh" ? null : core.nameIn, epoch: core.cardLang === "zh" ? null : function () { return core.nameEpoch; } });
		if (core.cardLang !== "zh") core.sayHook = say.any;
		App.say = say;
	};
	App.say = say;
	App.zhPrompt = function (text) { return say.prompt(text); };
	App.zhMsg = function (text) { return say.msg(text); };
	App.zhResult = function (win, reason) { return say.result(win, reason); };
}

return { create: create };
});
