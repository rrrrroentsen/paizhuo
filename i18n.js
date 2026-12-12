// 牌桌 · words — which language the interface speaks, and T(): every piece of interface text goes through it.
//
// The interface is written in Chinese. T("由 {0} 进化", name) gives that sentence in the language in use: in Chinese
// the sentence itself, otherwise what lang-en.js / lang-ja.js hold for it (a sentence they do not hold stays Chinese
// and is noted in T.missing, which the tests read). {0} {1} ... are the values; {0|card|cards} picks a word by number
// (the first when the value is 1). Z("中文") marks Chinese that is compared with data and never shown.
// tools/lang/check.js holds the files to this: no Chinese text outside T() and Z(), every sentence in both other languages.
(function (root) {
"use strict";
const LANGS = ["en", "zh", "ja"];
// lang: off - each language's name in its own writing
const NAMES = { en: "English", zh: "中文", ja: "日本語" };
// lang: on
const HTML_LANG = { en: "en", zh: "zh-CN", ja: "ja" };
const PLACE = /\{(\d+)(?:\|([^{}|]*)\|([^{}|]*))?\}/g;
const state = { lang: LANGS.indexOf(root.PTCG_LANG) >= 0 ? root.PTCG_LANG : "zh", dict: null };
const missing = Object.create(null);

// "回合¦结束回合按钮" is the word 回合 as it stands on one particular button: what follows ¦ only tells two uses of
// the same Chinese words apart for the other languages, and is never shown.
function plain(key) { const i = key.indexOf("\u00a6"); return i < 0 ? key : key.slice(0, i); }
function lookup(key) {
	if (!state.dict) return plain(key);
	const hit = state.dict[key];
	if (typeof hit === "string") return hit;
	missing[key] = 1;
	return plain(key);
}
// A value that goes into a sentence may itself be Chinese - the name of a card, something the rules engine said.
// In another language it is passed through T.map first (the interface sets it: names and texts of that language's
// cards, the engine's sentences); in Chinese nothing is done to it.
const HAN = /[\u3400-\u9fff]/;
function shownValue(v) {
	const s = String(v);
	return state.dict && T.map && HAN.test(s) ? String(T.map(s)) : s;
}
function fill(tpl, args) {
	if (tpl.indexOf("{") < 0) return tpl;
	return tpl.replace(PLACE, function (m, i, one, other) {
		i = Number(i);
		if (i >= args.length) return m;
		if (one !== undefined) return Number(args[i]) === 1 ? one : other;
		return shownValue(args[i]);
	});
}
function T(key) {
	const args = Array.prototype.slice.call(arguments, 1);
	return fill(lookup(String(key)), args);
}
// The same, for a sentence with things in it that are not text (a chip, an icon): gives the pieces in order,
// ready to be the children of an element.
T.nodes = function (key) {
	const args = Array.prototype.slice.call(arguments, 1);
	const tpl = lookup(String(key));
	const out = [];
	let last = 0;
	tpl.replace(PLACE, function (m, i, one, other, pos) {
		if (pos > last) out.push(tpl.slice(last, pos));
		last = pos + m.length;
		i = Number(i);
		if (i >= args.length) { out.push(m); return m; }
		const v = args[i];
		if (one !== undefined) out.push(Number(v) === 1 ? one : other);
		else if (v !== null && v !== undefined && v !== "" && v !== false) out.push(typeof v === "object" ? v : shownValue(v));
		return m;
	});
	if (last < tpl.length) out.push(tpl.slice(last));
	return out;
};
// lang-en.js, lang-ja.js and lang-zh.js call this once with everything they hold (the Chinese one has no words of
// the interface in it: those are what this tool is written in)
T.use = function (lang, pack) {
	if (lang !== state.lang || !pack) return false;
	if (lang !== "zh") {
		if (!pack.t || typeof pack.t !== "object") return false;
		state.dict = pack.t;
	}
	T.pack = pack;
	return true;
};
T.has = function (key) { return !state.dict || typeof state.dict[key] === "string"; };
// A sentence that was kept somewhere in Chinese (the reason in the record of a match, a word the engine uses): what
// it is in the language in use, or undefined when it is none of the interface's sentences (and always in Chinese).
T.known = function (key) { return state.dict && typeof state.dict[key] === "string" ? state.dict[key] : undefined; };
T.langs = LANGS;
T.names = NAMES;
T.htmlLang = HTML_LANG;
T.missing = missing;
T.pack = null;
T.map = null;
Object.defineProperty(T, "lang", { get: function () { return state.lang; } });
// only for tests that run several languages in one process
T.reset = function (lang) { state.lang = LANGS.indexOf(lang) >= 0 ? lang : "zh"; state.dict = null; T.pack = null; T.map = null; for (const k in missing) delete missing[k]; };

function Z(s) { return s; }

root.T = T;
root.Z = Z;
if (typeof module === "object" && module.exports) module.exports = { T: T, Z: Z };
})(typeof window !== "undefined" ? window : globalThis);
