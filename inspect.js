// 牌桌 · looking at a card: the card alone on a dark stage, to be turned with a finger - tilted, turned right round
// to its back, with an edge that has thickness, a light that moves over it, and a foil for the rarer printings.
// The picture of a card is one flat picture (nothing is known about what in it is in front of what), so the card
// turns as a whole: nothing inside the picture moves against anything else.
// The first half needs no page (Node can test it): the angles, what a finger's movement does to them, how the card
// slows down after it is let go, what the phone's own turning adds, where the light falls, which foil a rarity
// gets, how large the card is shown, the pieces of its rim, and this tool's own drawing for the back of the cards
// (as plain data).
// The second half is the screen itself, and the back of the cards: the drawing, or a picture the player adds.
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGInspect = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// ------------------------------------------------------------------ the angles
// A pose is { yaw, pitch }, in degrees.
//   yaw    turned about the upright axis: 0 is face on, 180 the back; it may be any number (round and round).
//          Positive: the right edge goes away from the viewer.
//   pitch  tipped: positive, the top edge goes away. Kept within PITCH_MAX either way.
const RATIO = 63 / 88;                     // a card: width over height
const PITCH_MAX = 50;
const TURN = 150;                          // a finger moved across the width of the card turns it this far
const TIP = 110;                           // ... and moved by the width of the card up or down tips it this far
const FRICTION = 0.94;                     // what is left of the speed after one sixtieth of a second
const THICK = 0.014;                       // the thickness of the card as a part of its width (a real card: 0.005; thicker here, to be seen)
const clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
const r1 = function (v) { return Math.round(v * 10) / 10; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };
// the yaw as an angle from -180 (not included) to 180
function norm(a) {
	a = a % 360;
	if (a > 180) a -= 360;
	if (a <= -180) a += 360;
	return a;
}
// which side is towards the viewer
function side(yaw) { return Math.abs(norm(yaw)) < 90 ? "front" : "back"; }
// a finger moved by dx, dy over a card that is w wide: the card's surface goes with the finger
function drag(pose, dx, dy, w) {
	const k = w > 0 ? 1 / w : 0;
	return { yaw: pose.yaw + dx * k * TURN, pitch: clamp(pose.pitch - dy * k * TIP, -PITCH_MAX, PITCH_MAX) };
}
// After the finger lets go the card turns on by itself and slows down. vel: degrees per millisecond; dt: milliseconds.
// Tipped as far as it goes, it stops tipping. Returns { pose, vel, moving }.
function coast(pose, vel, dt) {
	const yaw = pose.yaw + vel.yaw * dt;
	let pitch = pose.pitch + vel.pitch * dt, vp = vel.pitch;
	if (pitch > PITCH_MAX) { pitch = PITCH_MAX; vp = 0; } else if (pitch < -PITCH_MAX) { pitch = -PITCH_MAX; vp = 0; }
	const f = Math.pow(FRICTION, dt / (1000 / 60));
	const v = { yaw: vel.yaw * f, pitch: vp * f };
	return { pose: { yaw: yaw, pitch: pitch }, vel: v, moving: Math.abs(v.yaw) + Math.abs(v.pitch) > 0.004 };
}
// the speed a finger had when it let go: from its last moves ({ t, x, y }), over a card w wide; never faster than
// a whole turn in a third of a second
function fling(moves, w) {
	if (!moves || moves.length < 2 || !(w > 0)) return { yaw: 0, pitch: 0 };
	const last = moves[moves.length - 1];
	let first = last;
	for (let i = moves.length - 2; i >= 0; i--) { if (last.t - moves[i].t > 90) break; first = moves[i]; }
	const dt = last.t - first.t;
	if (!(dt > 8)) return { yaw: 0, pitch: 0 };
	return { yaw: clamp((last.x - first.x) / w * TURN / dt, -1.1, 1.1), pitch: clamp(-(last.y - first.y) / w * TIP / dt, -0.5, 0.5) };
}
// a turn the card makes by itself (back to face on, over to its other side): fast first, then gently into place
function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
function between(a, b, t) { return { yaw: a.yaw + (b.yaw - a.yaw) * t, pitch: a.pitch + (b.pitch - a.pitch) * t }; }
// where "face on" is from a pose: the nearest whole turn (the card goes back the short way)
function home(pose) { return { yaw: Math.round(pose.yaw / 360) * 360, pitch: 0 }; }
// where the other side is: half a turn on from the side that is shown, in the direction the card was last turned
function flipped(pose, dir) { return { yaw: Math.round(pose.yaw / 180) * 180 + (dir < 0 ? -180 : 180), pitch: 0 }; }
// What the phone's own turning adds. beta, gamma: as the phone reports them, in degrees (beta: its top tipped
// towards the holder; gamma: tipped over to its right). base: what they were when "face on" was fixed.
// angle: how far the picture on the screen is turned against the phone (0, 90, 180, 270).
// The card leans the way the phone is leant, and no further than a glance to the side.
function tilt(beta, gamma, base, angle) {
	let db = beta - base.beta;
	const dg = gamma - base.gamma;
	if (db > 180) db -= 360; else if (db < -180) db += 360;               // beta goes round at 180
	let yaw = dg, pitch = -db;
	if (angle === 90) { yaw = db; pitch = dg; }
	else if (angle === 270) { yaw = -db; pitch = -dg; }
	else if (angle === 180) { yaw = -dg; pitch = db; }
	return { yaw: clamp(yaw * 1.3, -34, 34), pitch: clamp(pitch * 1.3, -30, 30) };
}

// ------------------------------------------------------------------ the light
// The lamp is where the viewer is. On a card held face on the light falls in the middle; as the card is turned the
// bright spot wanders to the edge that comes nearer, and off the card. x, y: where on that side, in per cent of its
// width and height; a: how strong, 0 to 1 (nothing on a side that is turned away).
function shine(yaw, pitch, which) {
	const local = which === "back" ? norm(yaw - 180) : norm(yaw);
	const off = Math.abs(local);
	if (off >= 90) return { x: 50, y: 50, a: 0 };
	const lean = Math.min(1, (off + Math.abs(pitch)) / 55);
	return { x: r1(clamp(50 - local * 1.4, -40, 140)), y: r1(clamp(50 + pitch * 1.4, -40, 140)), a: r3((0.16 + lean * 0.55) * (off > 70 ? (90 - off) / 20 : 1)) };
}
// The foil of a printing, by its rarity (rank: core.rarityRank of it):
//   gold    the gold cards                                      UR and above
//   art     full-picture cards with a fine texture              S, AR, CHR, SR, CSR, SSR, HR, SAR
//   holo    the rainbow sheen of a rare card                    ★, R, RR, RRR, promos, ACE ...
//   mirror  an ordinary card in its shiny parallel printing     C★, U★★, 无标记✦ ...
//   plain   nothing but the light
function foilOf(rarity, rank) {
	rank = Number(rank) || 0;
	if (rank >= 98) return "gold";
	if (rank >= 76) return "art";
	if (rank >= 35) return "holo";
	return /[★✦✧◇]/.test(String(rarity || "")) ? "mirror" : "plain";
}
// (the names say what is drawn here - a guess from the rarity mark, not a record of how the real card is printed)
const FOIL_ZH = { gold: T("金色闪光"), art: T("纹理闪光"), holo: T("彩虹闪光"), mirror: T("镜面闪光"), plain: "" };
const FOIL_K = { gold: 0.66, art: 0.6, holo: 0.52, mirror: 0.5, plain: 0 };
// How the foil lies for the angles the front is seen at: where its colours are (per cent; they run across the card
// as it turns) and how strong they are (0 to 1; a card held still and face on shows little of them).
function foilAt(yaw, pitch, kind) {
	const local = norm(yaw), off = Math.abs(local), k = FOIL_K[kind] || 0;
	if (!k || off >= 90) return { x: 50, y: 50, a: 0 };
	const lean = Math.min(1, (off + Math.abs(pitch)) / 40);
	return { x: r1(50 + local * 1.7), y: r1(50 + pitch * 1.7), a: r3((0.34 + lean * 0.66) * (off > 70 ? (90 - off) / 20 : 1) * k) };
}

// ------------------------------------------------------------------ how large the card is shown
// The card stands in the middle of a stage of W x H; above and below the stage the screen goes on for `above` and
// `below` (the title, the buttons). Seen from EYE card widths away and turned, the card reaches further than its
// own size: its near edge looks larger, and edge on and tipped it stands on its corner - REACH_W times its width,
// REACH_H times its height at the most. So: face on it keeps to its stage; turned any way it stays on the screen
// (what then passes behind the title or the buttons is the sliver of a card seen edge on).
const EYE = 3.6, REACH_W = 1.22, REACH_H = 1.27, FACE_H = 0.96, MAX_W = 520;
function fit(W, H, above, below) {
	const beyond = Math.max(0, Math.min(Number(above) || 0, Number(below) || 0));
	const h = Math.min(H * FACE_H, (H + 2 * beyond) / REACH_H);
	const w = Math.max(90, Math.floor(Math.min(W / REACH_W, MAX_W, h * RATIO)));
	return { w: w, h: Math.round(w / RATIO), t: Math.max(2, r1(w * THICK)) };
}
// The rim of a card of w x h with corners of radius r, as flat pieces: the four straight sides, and every corner in
// n pieces. Each piece: { x, y: its middle on the outline, len: its length, rot: which way the outline runs there }.
// The pieces of a corner overlap a little, so that nothing shows through between them.
function rim(w, h, r, n) {
	r = clamp(r, 0, Math.min(w, h) / 2);
	n = Math.max(1, Math.floor(n) || 1);
	const out = [{ x: w / 2, y: 0, len: w - 2 * r, rot: 0 }, { x: w, y: h / 2, len: h - 2 * r, rot: 90 }, { x: w / 2, y: h, len: w - 2 * r, rot: 180 }, { x: 0, y: h / 2, len: h - 2 * r, rot: 270 }];
	if (r > 0) {
		for (const c of [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]]) {
			for (let i = 0; i < n; i++) {
				const a0 = (c[2] + 90 * i / n) * Math.PI / 180, a1 = (c[2] + 90 * (i + 1) / n) * Math.PI / 180;
				const x0 = c[0] + r * Math.cos(a0), y0 = c[1] + r * Math.sin(a0), x1 = c[0] + r * Math.cos(a1), y1 = c[1] + r * Math.sin(a1);
				out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, len: Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) * 1.15, rot: (a0 + a1) / 2 * 180 / Math.PI + 90 });
			}
		}
	}
	const r2 = function (v) { return Math.round(v * 100) / 100; };
	return out.map(function (p) { return { x: r2(p.x), y: r2(p.y), len: r2(Math.max(0.5, p.len)), rot: r2(p.rot) }; });
}

// ------------------------------------------------------------------ this tool's own back of the cards
// A drawing of this tool: the dark green and the gold lines of its icon, and in the middle the small square on its
// corner that the icon has. Lines and shapes only - no lettering, no picture of anything. It reads the same turned
// upside down. Plain data: [tag, attributes, children], for a box of 630 x 880.
const BACK_W = 630, BACK_H = 880;
function backDrawing(uid) {
	const id = function (n) { return "ib" + (uid || "") + n; };
	const GOLD = "#f0b84a";
	const diamond = function (cx, cy, r) { return "M" + cx + " " + (cy - r) + "L" + (cx + r) + " " + cy + "L" + cx + " " + (cy + r) + "L" + (cx - r) + " " + cy + "Z"; };
	const kids = [];
	kids.push(["defs", {}, [
		["linearGradient", { id: id("g"), x1: 0, y1: 0, x2: 0, y2: 1 }, [["stop", { offset: 0, "stop-color": "#1d4038" }], ["stop", { offset: 0.5, "stop-color": "#163129" }], ["stop", { offset: 1, "stop-color": "#1d4038" }]]],
		["radialGradient", { id: id("r"), cx: 0.5, cy: 0.5, r: 0.6 }, [["stop", { offset: 0, "stop-color": GOLD, "stop-opacity": 0.2 }], ["stop", { offset: 0.55, "stop-color": GOLD, "stop-opacity": 0.05 }], ["stop", { offset: 1, "stop-color": GOLD, "stop-opacity": 0 }]]],
		["pattern", { id: id("p"), x: 0, y: 5, width: 30, height: 30, patternUnits: "userSpaceOnUse" }, [["path", { d: "M0 15L15 0L30 15L15 30Z", fill: "none", stroke: GOLD, "stroke-width": 1, "stroke-opacity": 0.13 }]]],
		["clipPath", { id: id("c") }, [["rect", { x: 46, y: 46, width: BACK_W - 92, height: BACK_H - 92, rx: 8 }]]],
	]]);
	kids.push(["rect", { x: 0, y: 0, width: BACK_W, height: BACK_H, fill: "url(#" + id("g") + ")" }]);
	kids.push(["rect", { x: 46, y: 46, width: BACK_W - 92, height: BACK_H - 92, rx: 8, fill: "url(#" + id("p") + ")" }]);
	kids.push(["rect", { x: 0, y: 0, width: BACK_W, height: BACK_H, fill: "url(#" + id("r") + ")" }]);
	// the frame: a strong line, a fine line inside it
	kids.push(["rect", { x: 24, y: 24, width: BACK_W - 48, height: BACK_H - 48, rx: 20, fill: "none", stroke: GOLD, "stroke-width": 4 }]);
	kids.push(["rect", { x: 38, y: 38, width: BACK_W - 76, height: BACK_H - 76, rx: 12, fill: "none", stroke: GOLD, "stroke-width": 1.4, "stroke-opacity": 0.75 }]);
	// long lines from the middle to the frame, cut off by it
	const rays = [];
	for (let i = 0; i < 16; i++) {
		const a = (i + 0.5) * Math.PI / 8;
		rays.push(["path", { d: "M315 440L" + Math.round(315 + 700 * Math.cos(a)) + " " + Math.round(440 + 700 * Math.sin(a)), stroke: GOLD, "stroke-width": 1, "stroke-opacity": 0.16 }]);
	}
	kids.push(["g", { "clip-path": "url(#" + id("c") + ")" }, rays]);
	// the middle: squares on their corners, one inside the other, and the small one of the icon
	kids.push(["path", { d: diamond(315, 440, 206), fill: "#132b25", stroke: GOLD, "stroke-width": 4, "stroke-linejoin": "round" }]);
	kids.push(["path", { d: diamond(315, 440, 184), fill: "none", stroke: GOLD, "stroke-width": 1.4, "stroke-opacity": 0.8, "stroke-linejoin": "round" }]);
	kids.push(["circle", { cx: 315, cy: 440, r: 108, fill: "#1b3a33", stroke: GOLD, "stroke-width": 3 }]);
	kids.push(["circle", { cx: 315, cy: 440, r: 94, fill: "none", stroke: GOLD, "stroke-width": 1.2, "stroke-opacity": 0.7, "stroke-dasharray": "2 9", "stroke-linecap": "round" }]);
	kids.push(["path", { d: diamond(315, 440, 52), fill: "#4a3b1a", stroke: GOLD, "stroke-width": 6, "stroke-linejoin": "round" }]);
	kids.push(["path", { d: diamond(315, 440, 22), fill: GOLD }]);
	// above and below it: a row of small squares on their corners; the same again, turned round
	for (const y of [146, BACK_H - 146]) {
		kids.push(["path", { d: diamond(315, y, 20), fill: "none", stroke: GOLD, "stroke-width": 3, "stroke-linejoin": "round" }]);
		kids.push(["path", { d: diamond(315, y, 7), fill: GOLD }]);
		for (const x of [263, 367]) kids.push(["path", { d: diamond(x, y, 10), fill: GOLD, "fill-opacity": 0.85 }]);
		for (const x of [176, 454]) kids.push(["path", { d: "M" + (x - 46) + " " + y + "L" + (x + 46) + " " + y, stroke: GOLD, "stroke-width": 1.6, "stroke-opacity": 0.8, "stroke-linecap": "round" }]);
	}
	// the corners of the frame
	for (const c of [[66, 66, 1, 1], [BACK_W - 66, 66, -1, 1], [66, BACK_H - 66, 1, -1], [BACK_W - 66, BACK_H - 66, -1, -1]]) {
		kids.push(["path", { d: "M" + c[0] + " " + (c[1] + 44 * c[3]) + "L" + c[0] + " " + c[1] + "L" + (c[0] + 44 * c[2]) + " " + c[1], fill: "none", stroke: GOLD, "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }]);
		kids.push(["path", { d: diamond(c[0] + 20 * c[2], c[1] + 20 * c[3], 6), fill: GOLD, "fill-opacity": 0.9 }]);
	}
	return ["svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 " + BACK_W + " " + BACK_H, preserveAspectRatio: "none", role: "img", "aria-label": T("卡背") }, kids];
}
// A picture of the player's own is cut to the shape of a card and kept between PIC_MIN and PIC_W wide.
const PIC_W = 756, PIC_MIN = 252;
// Which part of a picture of iw x ih becomes the back of a card: as much of it as has the shape of a card, taken
// from its middle. Returns { sx, sy, sw, sh } in the picture, and the size it is kept at.
function crop(iw, ih) {
	let sw = iw, sh = ih;
	if (iw / ih > RATIO) sw = ih * RATIO; else sh = iw / RATIO;
	const w = clamp(Math.round(sw), PIC_MIN, PIC_W);
	return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw: sw, sh: sh, w: w, h: Math.round(w / RATIO) };
}
// is w x h a size crop() keeps pictures at?
function keptSize(w, h) { return w === Math.floor(w) && w >= PIC_MIN && w <= PIC_W && h === Math.round(w / RATIO); }

// ------------------------------------------------------------------ a larger picture of the card
// The pictures this tool shows are small (300 x 419): plenty on the table, soft when one card fills a phone's
// screen at three times that. Where the player has switched it on, a larger picture of the same printing is asked
// for elsewhere: at a card database kept by players, which files its pictures under the code of the card's set and
// the card's number. What that address is for a printing is worked out here; nothing here asks for anything.
// (README-dev says what of this is known from the original project's own list of addresses, and what is assumed.)
const HD_GAIN = 1.3;                       // "larger": at least this many times as wide as the picture it would replace
const HD_BASE_W = 300;                     // the width of the pictures this tool shows
// The number of a printing as it stands in such an address: "028/207" -> "028", "15 01/07" -> "1501", "FIR" (a
// basic energy) -> "FIR". "" for a printing that has no number of its own ("SV-P": a promo that was given none).
function hdNo(number) {
	const no = String(number == null ? "" : number).split("/")[0].replace(/\s+/g, "");
	return /^\d{1,4}$/.test(no) || /^[A-Z]{3}$/.test(no) ? no : "";
}
// A product sold in several boxes has a digit after its code in the official list (CSVE1C1 and CSVE1C2 are the two
// halves of CSVE1C; CS4.1C-1 is one box of CS4.1C): the set is the code without it.
function hdStem(code) {
	const c = String(code == null ? "" : code), m = /^(.*C)-?\d+$/.exec(c);
	return m ? m[1] : c;
}
// The sets a printing's picture may be filed under, the likeliest first; two at most.
// info: { number, set, code } as core.printInfo gives them (set: the product the card belongs to, code: the one its
// picture is filed under here).
function hdSets(info) {
	const den = String(info && info.number != null ? info.number : "").split("/")[1];
	const promo = den ? /^([A-Za-z0-9]+)-P$/.exec(den.trim()) : null;
	if (promo) return [promo[1] + "P"];           // promos are one set whichever product they came with: 144/SV-P is SVP 144
	const out = [];
	for (const c of [info ? info.set : "", info ? info.code : ""]) {
		const s = hdStem(c);
		if (/^[A-Za-z0-9][A-Za-z0-9._\-]*$/.test(s) && out.indexOf(s) < 0) out.push(s);
	}
	return out.slice(0, 2);
}
// The addresses to ask at, in order: [{ set, no, url }]. None for a printing without a number of its own.
function hdUrls(pattern, info) {
	const no = hdNo(info ? info.number : "");
	if (!no || typeof pattern !== "string" || pattern.indexOf("{set}") < 0 || pattern.indexOf("{no}") < 0) return [];
	return hdSets(info).map(function (s) {
		return { set: s, no: no, url: pattern.split("{set}").join(encodeURIComponent(s)).split("{no}").join(encodeURIComponent(no)) };
	});
}
// Is it clear which picture is filed under this printing's number? Printings that share a number within one
// collection are one card with different finishes (C, C★, C★★) - one larger picture does for all of them, and it
// shows the card without a finish. But two of them with the same rarity as well are two different pictures under
// one number, and nothing says which of them is filed there: then none is asked for.
function hdClear(print, group) {
	if (!print) return false;
	const seen = {};
	for (const q of group || []) {
		if (q[0] !== print[0] || q[2] !== print[2]) continue;
		const k = "r" + (q[3] || "");
		if (seen[k]) return false;
		seen[k] = true;
	}
	return true;
}
// Is a picture of w x h worth showing in place of one that is `shown` wide? "" when it is; otherwise why not:
// "empty" (no picture at all), "shape" (not a card's), "small" (not really larger).
function hdAccept(w, h, shown) {
	if (!(w > 0 && h > 0)) return "empty";
	const r = w / h;
	if (r < RATIO * 0.92 || r > RATIO * 1.08) return "shape";
	if (w < (shown > 0 ? shown : HD_BASE_W) * HD_GAIN) return "small";
	return "";
}
// What a try at one address came to, said in a few words (res: "" it is shown, or why not; w, h: what arrived).
function hdSay(res, w, h) {
	const size = w > 0 && h > 0 ? T("（{0}×{1}）", w, h) : "";
	if (res === "") return T("取到了{0}", size);
	if (res === "small") return T("对方的图不比现在的大{0}", size);
	if (res === "shape") return T("取到的不是一张卡的形状{0}", size);
	if (res === "slow") return T("等了很久没有回应");
	if (res === "wait") return T("正在取");
	if (res === "other") return T("和这张不是同一张图，没有去取");
	return T("没有这张图，或者对方不让取");
}
// ---- the same picture under another printing
// Where nothing is filed under a printing's own number - a card of a deck product, say - the very same picture may
// be filed under the number the card is first shown under. Whether two printings show the same picture is written
// nowhere: their two small pictures are laid side by side, each brought down to HD_CMP_W x HD_CMP_H shades of grey.
const HD_CMP_W = 60, HD_CMP_H = 84;
// the printing of this number without a finish (C for C★★), if there is one: the picture as it is filed
function hdPlain(print, group) {
	if (!print || !/[★✦✧◇]/.test(print[3] || "")) return print || null;
	for (const q of group || []) if (q[0] === print[0] && q[2] === print[2] && !/[★✦✧◇]/.test(q[3] || "")) return q;
	return print;
}
// The printing to look at when nothing is filed under `print`'s own number: the one the card is first shown in
// (def) - unless that is print's own number, or it is not clear which picture is meant by it.
function hdHome(print, group, def) {
	if (!print || !def) return null;
	if (def[0] === print[0] && def[2] === print[2]) return null;
	return hdClear(def, group) ? def : null;
}
// shades of grey of a picture given as reds, greens, blues and alphas: one number per dot
function hdGrey(rgba) {
	const n = Math.floor((rgba ? rgba.length : 0) / 4), out = new Array(n);
	for (let i = 0; i < n; i++) out[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
	return out;
}
// How far apart two such pictures are: the mean difference over all dots, and over the dots of the drawing alone
// (the upper middle of a card, where reprints of one picture have nothing that differs).
function hdApart(a, b) {
	const W = HD_CMP_W, H = HD_CMP_H;
	if (!a || !b || a.length !== W * H || b.length !== W * H) return { all: 255, art: 255 };
	const x0 = Math.round(W * 0.06), x1 = Math.round(W * 0.94), y0 = Math.round(H * 0.08), y1 = Math.round(H * 0.52);
	let all = 0, art = 0, n = 0;
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const d = Math.abs(a[y * W + x] - b[y * W + x]);
		all += d;
		if (x >= x0 && x < x1 && y >= y0 && y < y1) { art += d; n++; }
	}
	return { all: all / (W * H), art: art / n };
}
// The same picture? Measured on the real pictures of one card: a reprint of the same picture is about 1 apart
// (0 to 255), another picture of the same card 22 and more - the bar lies well clear of both.
function hdAlike(a, b) { const d = hdApart(a, b); return d.all < 6 && d.art < 8; }

// ====================================================================== the part that touches the page
function install(App) {
	const h = App.h, icon = App.icon, clear = App.clear;
	let core = null;
	const NS = "http://www.w3.org/2000/svg";
	let serial = 0;
	function svgOf(node) {
		const el = document.createElementNS(NS, node[0]);
		const at = node[1] || {};
		for (const k of Object.keys(at)) el.setAttribute(k, String(at[k]));
		for (const kid of node[2] || []) el.appendChild(svgOf(kid));
		return el;
	}

	// ---------------------------------------------------------------- the back of the cards
	// The player's picture is kept beside the pictures for the table (mat.js), under a name of its own that is not
	// one of theirs - so their housekeeping leaves it alone, and "delete everything" takes it along.
	const PIC_ID = "b:back";
	let picUrl = null;                        // a promise of an address for <img>, or null: not asked for yet
	const pics = function () { return App.mat && App.mat.pics ? App.mat.pics : null; };
	function forgetUrl() { const p = picUrl; picUrl = null; if (p) p.then(function (u) { if (u) URL.revokeObjectURL(u); }); }
	function urlOfPic() {
		if (!picUrl) {
			const store = pics();
			picUrl = (store ? store.get(PIC_ID) : Promise.resolve(null)).then(function (b) { return b ? URL.createObjectURL(b) : ""; }, function () { return ""; });
		}
		return picUrl;
	}
	// is the back that is shown the player's picture?
	function ownBack() { const b = core.back(); return !!(b.pic && b.on); }
	// What is described and what is there are brought into line: a description without its picture goes (the
	// browser may have thrown the picture away), and so does a picture that is not described.
	function reconcile() {
		const store = pics();
		if (!store) { if (core.back().pic) { core.setBack(null); changed(); } return Promise.resolve(); }
		return store.has(PIC_ID).then(function (there) {
			const b = core.back();
			if (b.pic && !there) { core.setBack(null); forgetUrl(); changed(); }
			else if (!b.pic && there) store.del(PIC_ID);
		}, function () { /* the store cannot be read right now: everything is left as it is */ });
	}
	function toBlob(canvas, q) {
		return new Promise(function (resolve, reject) {
			if (canvas.toBlob) canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error("no picture")); }, "image/jpeg", q);
			else {
				try {
					const bin = atob(canvas.toDataURL("image/jpeg", q).split(",")[1]), arr = new Uint8Array(bin.length);
					for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
					resolve(new Blob([arr], { type: "image/jpeg" }));
				} catch (e) { reject(e); }
			}
		});
	}
	const CANNOT = T("这张图片打不开。换一张 JPG 或 PNG 试试。");
	function opened(file) {
		const src = URL.createObjectURL(file);
		const done = function () { URL.revokeObjectURL(src); };
		return new Promise(function (resolve, reject) {
			const img = new Image();
			img.onload = function () { if (img.naturalWidth && img.naturalHeight) resolve(img); else reject(new Error(CANNOT)); };
			img.onerror = function () { reject(new Error(CANNOT)); };
			img.src = src;
		}).then(function (img) { return { img: img, done: done }; }, function (e) { done(); throw e; });
	}
	// what is drawn of a picture, as a JPEG of w x h
	function drawn(img, c, w, hh) {
		const cv = document.createElement("canvas");
		cv.width = w; cv.height = hh;
		const ctx = cv.getContext("2d");
		ctx.fillStyle = "#163129"; ctx.fillRect(0, 0, w, hh);                    // behind a see-through picture: the green of this tool's own back
		if (c) ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, w, hh); else ctx.drawImage(img, 0, 0, w, hh);
		return toBlob(cv, 0.86).then(function (blob) { return { blob: blob, w: w, h: hh }; });
	}
	// a picture of any size and kind the browser can open becomes a JPEG in the shape of a card
	function readPicture(file) {
		return opened(file).then(function (o) {
			const c = crop(o.img.naturalWidth, o.img.naturalHeight);
			return drawn(o.img, c, c.w, c.h).then(function (v) { o.done(); return v; }, function (e) { o.done(); throw e; });
		});
	}
	const FULL = T("没有存下来：这台设备给这个网站的空间满了。");
	// A picture chosen by the player becomes the back of the cards; resolves with { kept }: whether the device kept
	// it. Described first: when the description cannot be stored, nothing has changed. Then the picture takes the
	// place of the one before it.
	function takeIn(file) {
		const store = pics();
		if (!store) return Promise.reject(new Error(T("这个浏览器存不了图片。")));
		return readPicture(file).then(function (p) {
			const t = Date.now(), now = core.setBack({ w: p.w, h: p.h, t: t }, true);
			if (!now.pic || now.pic.t !== t || now.pic.w !== p.w || now.pic.h !== p.h) throw new Error(FULL);
			return store.del(PIC_ID).then(function () { return store.put(PIC_ID, p.blob); }).then(function (kept) { forgetUrl(); changed(); return { kept: kept }; });
		});
	}
	function dropPicture() {
		const store = pics();
		core.setBack(null);
		forgetUrl();
		changed();
		return store ? store.del(PIC_ID) : Promise.resolve(false);
	}
	// the player's picture, or this tool's drawing (the picture stays on the device either way); false: not stored
	function useOwn(on) {
		const b = core.back();
		if (!b.pic) return true;
		const took = core.setBack(b.pic, !!on).on === !!on;
		changed();
		return took;
	}
	// the back as an element that fills its box: the drawing, and over it the picture when one is in use
	function backArt(cls) {
		const box = h("div", { class: cls });
		box.appendChild(svgOf(backDrawing(++serial)));
		if (ownBack()) {
			const img = h("img", { class: "back-pic", alt: "", draggable: "false" });
			box.appendChild(img);
			urlOfPic().then(function (u) { if (u) { img.addEventListener("load", function () { img.classList.add("ok"); box.classList.add("own"); }); img.src = u; } else img.remove(); });
		}
		return box;
	}
	function changed() { if (S.open) fillBack(); }

	// ---- backups: the picture travels in the backup file as text, like the pictures for the table
	function asText(blob) {
		return new Promise(function (resolve, reject) {
			const rd = new FileReader();
			rd.onload = function () { resolve(String(rd.result || "")); };
			rd.onerror = function () { reject(rd.error || new Error("read")); };
			rd.readAsDataURL(blob);
		});
	}
	const DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
	function fromText(text) {
		if (typeof text !== "string" || text.length > 2400000 || !DATA_URL.test(text)) return null;
		try {
			const bin = atob(text.slice(text.indexOf(",") + 1)), arr = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
			return new Blob([arr], { type: text.slice(5, text.indexOf(";")) });
		} catch (e) { return null; }
	}
	// "data:image/jpeg;base64,..." when a picture of the player's is on this device, otherwise ""
	function backupImage() {
		const store = pics();
		if (!core.back().pic || !store) return Promise.resolve("");
		return store.get(PIC_ID).then(function (b) { return b ? asText(b) : ""; }).catch(function () { return ""; });
	}
	// After core.importBackup, and after the pictures for the table were put back (replacing empties their store,
	// this picture included): the picture the backup carries is put back if the description that is now on the
	// device has none (it is opened and saved again, like a picture the player picks); a description that is still
	// without its picture then goes. Resolves with whether there is a picture of the player's afterwards.
	function restoreImage(obj) {
		const store = pics();
		forgetUrl();
		const b = core.back();
		if (!b.pic || !store) { if (b.pic) core.setBack(null); changed(); return Promise.resolve(false); }
		return store.get(PIC_ID).then(function (here) {
			if (here) return true;
			const blob = keptSize(b.pic.w, b.pic.h) ? fromText(obj && obj.backImage) : null;
			if (!blob) return false;
			return opened(blob).then(function (o) {
				const same = o.img.naturalWidth === b.pic.w && o.img.naturalHeight === b.pic.h;      // the picture that was described?
				const made = same ? drawn(o.img, null, b.pic.w, b.pic.h) : Promise.resolve(null);
				return made.then(function (p) { o.done(); return p; }, function (e) { o.done(); throw e; });
			}).then(function (p) { return p ? store.put(PIC_ID, p.blob).then(function () { return true; }) : false; }).catch(function () { return false; });
		}).catch(function () { return false; }).then(function (there) {
			if (!there) core.setBack(null);
			forgetUrl();
			changed();
			return !!there;
		});
	}

	// ---------------------------------------------------------------- the screen
	// S.pose: where the finger (or a turn the card makes by itself) has put the card. On top of it, while they
	// last: a little lean under a mouse that passes over, and what the phone's own turning adds.
	const S = { open: false, root: null, els: null, view: null, foil: "plain", size: null, css: {}, pose: { yaw: 0, pitch: 0 }, vel: { yaw: 0, pitch: 0 }, coasting: false, anim: null, raf: 0, last: 0, dir: 1,
		drag: null, taps: 0, tapAt: 0, hover: { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0 }, motion: { on: false, base: null, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, got: false, timer: 0 },
		hinted: false, before: null, onClose: null, hd: null };
	const moves = function () { return !!App.animOn && App.animOn(); };            // does the card move by itself (settling in, turning on after a flick, turning over)?
	function total() {
		return { yaw: S.pose.yaw + S.hover.yaw + S.motion.yaw, pitch: clamp(S.pose.pitch + S.hover.pitch + S.motion.pitch, -62, 62) };
	}
	function paint() {
		if (!S.open) return;
		const t = total(), st = S.els.card.style;
		st.transform = "rotateX(" + t.pitch.toFixed(2) + "deg) rotateY(" + t.yaw.toFixed(2) + "deg)";
		st.webkitTransform = st.transform;
		const f = shine(t.yaw, t.pitch, "front"), b = shine(t.yaw, t.pitch, "back"), g = foilAt(t.yaw, t.pitch, S.foil);
		// (only what has changed is written: the side that is turned away stays as it is for half of every turn)
		const put = function (k, v) { if (S.css[k] !== v) { S.css[k] = v; st.setProperty(k, v); } };
		put("--shine-x", f.x + "%"); put("--shine-y", f.y + "%"); put("--shine-a", String(f.a));
		put("--back-x", b.x + "%"); put("--back-y", b.y + "%"); put("--back-a", String(b.a));
		put("--foil-x", g.x + "%"); put("--foil-y", g.y + "%"); put("--foil-a", String(g.a));
		const s = side(t.yaw);
		if (S.root.dataset.side !== s) S.root.dataset.side = s;
	}
	function kick() { if (S.open && !S.raf) S.raf = requestAnimationFrame(frame); }
	function frame(now) {
		S.raf = 0;
		if (!S.open) return;
		const dt = clamp(now - (S.last || now), 0, 50) || 16;
		S.last = now;
		let busy = false;
		if (S.anim) {
			const k = S.anim.ms > 0 ? (now - S.anim.t0) / S.anim.ms : 1;
			if (k >= 1) { S.pose = { yaw: norm(S.anim.to.yaw), pitch: S.anim.to.pitch }; S.anim = null; }
			else { S.pose = between(S.anim.from, S.anim.to, ease(k)); busy = true; }
		} else if (S.coasting && !S.drag) {
			const r = coast(S.pose, S.vel, dt);
			S.pose = r.pose; S.vel = r.vel;
			if (r.moving) busy = true; else { S.coasting = false; S.pose.yaw = norm(S.pose.yaw); }
		}
		const near = 1 - Math.pow(0.8, dt / (1000 / 60));
		for (const o of [S.hover, S.motion]) {
			const dy = o.toYaw - o.yaw, dp = o.toPitch - o.pitch;
			if (Math.abs(dy) + Math.abs(dp) > 0.03) { o.yaw += dy * near; o.pitch += dp * near; busy = true; } else { o.yaw = o.toYaw; o.pitch = o.toPitch; }
		}
		paint();
		if (busy) kick(); else S.last = 0;
	}
	// the card turns to a pose by itself
	function turnTo(to, ms) {
		S.coasting = false; S.vel = { yaw: 0, pitch: 0 };
		if (!moves()) { S.anim = null; S.pose = { yaw: norm(to.yaw), pitch: to.pitch }; paint(); return; }
		S.anim = { from: { yaw: S.pose.yaw, pitch: S.pose.pitch }, to: to, t0: performance.now(), ms: ms };
		S.last = 0;
		kick();
	}
	function recenter() {
		S.hover.toYaw = 0; S.hover.toPitch = 0;
		if (S.motion.on) S.motion.base = null;                 // "face on" is how the phone is held now
		S.motion.toYaw = 0; S.motion.toPitch = 0;
		turnTo(home(S.pose), 420);
	}
	function flip() { turnTo(flipped(S.pose, S.dir), 520); }

	// ---- the finger (and the mouse)
	function down(e) {
		if (e.pointerType === "mouse" && e.button !== 0) return;
		if (S.drag && e.isPrimary === false) return;          // a second finger
		S.drag = null;                                        // (a press that begins although the one before never ended: that one is over)
		S.anim = null; S.coasting = false;
		// what the passing mouse had added stays where it is: the card does not jump under the press
		S.pose = { yaw: S.pose.yaw + S.hover.yaw, pitch: clamp(S.pose.pitch + S.hover.pitch, -PITCH_MAX, PITCH_MAX) };
		S.hover = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0 };
		S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, far: false, moves: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }] };
		try { S.els.stage.setPointerCapture(e.pointerId); } catch (err) { /* not every browser */ }
		S.root.classList.add("dragging");
		e.preventDefault();
	}
	function move(e) {
		const d = S.drag;
		if (!d) {
			// a mouse that only passes over: the card gives a little where it is
			if (e.pointerType === "mouse" && S.els && !S.anim && !S.coasting && moves()) {
				const r = S.els.stage.getBoundingClientRect();
				S.hover.toYaw = clamp((e.clientX - (r.left + r.width / 2)) / Math.max(1, S.size.w) * 16, -12, 12);
				S.hover.toPitch = clamp(((r.top + r.height / 2) - e.clientY) / Math.max(1, S.size.h) * 12, -9, 9);
				kick();
			}
			return;
		}
		if (e.pointerId !== d.id) return;
		const dx = e.clientX - d.x, dy = e.clientY - d.y;
		d.x = e.clientX; d.y = e.clientY;
		if (Math.abs(d.x - d.x0) + Math.abs(d.y - d.y0) > 8) d.far = true;
		d.moves.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
		if (d.moves.length > 12) d.moves.shift();
		if (dx) S.dir = dx > 0 ? 1 : -1;
		S.pose = drag(S.pose, dx, dy, S.size.w);
		if (d.far && !S.hinted) { S.hinted = true; S.els.hint.classList.add("gone"); }
		kick();
		e.preventDefault();
	}
	function up(e) {
		const d = S.drag;
		if (!d || e.pointerId !== d.id) return;
		S.drag = null;
		S.root.classList.remove("dragging");
		try { S.els.stage.releasePointerCapture(e.pointerId); } catch (err) { /* not every browser */ }
		if (e.type === "pointercancel") { S.pose.yaw = norm(S.pose.yaw); return; }
		if (!d.far && e.timeStamp - d.t0 < 320) {
			// a tap; two of them close together turn the card over
			if (S.taps && e.timeStamp - S.tapAt < 380) { S.taps = 0; flip(); } else { S.taps = 1; S.tapAt = e.timeStamp; }
			return;
		}
		S.taps = 0;
		if (moves()) {
			S.vel = fling(d.moves.concat([{ t: e.timeStamp, x: e.clientX, y: e.clientY }]), S.size.w);
			if (Math.abs(S.vel.yaw) + Math.abs(S.vel.pitch) > 0.02) { S.coasting = true; S.last = 0; kick(); return; }
		}
		S.pose.yaw = norm(S.pose.yaw);
	}
	function leave() { if (!S.drag) { S.hover.toYaw = 0; S.hover.toPitch = 0; kick(); } }
	// is something lying over this screen (a sheet opened from it)?
	function covered() {
		for (let n = S.root.nextElementSibling; n; n = n.nextElementSibling) if (!n.classList.contains("out")) return true;
		return false;
	}
	function key(e) {
		if (!S.open || covered()) return;
		const k = e.key;
		if (k === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
		const step = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[k];
		if (step) {
			e.preventDefault(); e.stopPropagation();
			S.anim = null; S.coasting = false;
			if (step[0]) S.dir = step[0] > 0 ? 1 : -1;
			S.pose = { yaw: norm(S.pose.yaw + step[0]), pitch: clamp(S.pose.pitch + step[1], -PITCH_MAX, PITCH_MAX) };
			kick();
		}
	}

	// ---- the phone's own turning
	// Leaning the phone leans the card a little further the same way. "Face on" is how the phone was held when
	// this was switched on (or when the card was last put back face on, or the screen turned with the phone).
	function screenAngle() {
		const so = window.screen && window.screen.orientation;
		const a = so && typeof so.angle === "number" ? so.angle : (typeof window.orientation === "number" ? window.orientation : 0);
		return ((Math.round(a / 90) * 90) % 360 + 360) % 360;
	}
	function onMotion(ev) {
		if (!S.open || !S.motion.on) return;
		const beta = ev.beta, gamma = ev.gamma;
		if (typeof beta !== "number" || typeof gamma !== "number" || !isFinite(beta) || !isFinite(gamma)) return;
		const m = S.motion;
		if (!m.got) { m.got = true; clearTimeout(m.timer); }
		if (!m.base) m.base = { beta: beta, gamma: gamma };
		const t = tilt(beta, gamma, m.base, screenAngle());
		m.toYaw = t.yaw; m.toPitch = t.pitch;
		kick();
	}
	function motionOff(say) {
		const m = S.motion;
		if (m.on) window.removeEventListener("deviceorientation", onMotion);
		clearTimeout(m.timer);
		m.on = false; m.base = null; m.got = false; m.toYaw = 0; m.toPitch = 0;
		if (S.els && S.els.motion) { S.els.motion.setAttribute("aria-pressed", "false"); S.els.motion.classList.remove("on"); }
		if (say) App.toast(say, 3400);
		kick();
	}
	function motionOn() {
		const m = S.motion;
		m.on = true; m.base = null; m.got = false;
		window.addEventListener("deviceorientation", onMotion);
		S.els.motion.setAttribute("aria-pressed", "true"); S.els.motion.classList.add("on");
		// a device without the sensor never says anything
		m.timer = setTimeout(function () { if (S.open && m.on && !m.got) motionOff(T("这台设备没有方向感应，卡牌只能用手指转。")); }, 1500);
	}
	// worth offering: where the browser knows of such a sensor and the screen is one that is touched (a phone, a tablet)
	function canMotion() {
		if (!window.DeviceOrientationEvent) return false;
		return (navigator.maxTouchPoints || 0) > 0 || !!(window.matchMedia && window.matchMedia("(any-pointer: coarse)").matches);
	}
	function toggleMotion() {
		if (S.motion.on) { motionOff(""); return; }
		const D = window.DeviceOrientationEvent;
		// some phones ask their owner first (an iPhone does), and only when they are asked from a tap
		if (typeof D.requestPermission === "function") {
			let asked = null;
			try { asked = D.requestPermission(); } catch (e) { asked = Promise.reject(e); }
			Promise.resolve(asked).then(function (answer) {
				if (!S.open || S.motion.on) return;
				if (answer === "granted") motionOn();
				else App.toast(T("没有得到方向感应的许可，卡牌只能用手指转。想重新允许：把牌桌完全关掉再打开，再点一次。"), 4800);
			}, function () { if (S.open) App.toast(T("方向感应打不开，卡牌只能用手指转。"), 3000); });
			return;
		}
		motionOn();
	}

	// ---- a larger picture of the card, where the player has switched that on (settings: 检视时加载高清图)
	// One address at a time is asked for, the way any page shows a picture of another site: this tool reads nothing
	// out of it and keeps nothing of it on the device, and the other site is told which site is asking (the page
	// itself asks every other site not to be told). What came is remembered while the page is open - the last few
	// pictures, and the addresses nothing came from - so that taking the same card out again asks for nothing.
	const HD_WAIT = 12000;                    // how long one address is waited for
	const HD_KEEP = 6;
	const hdKept = new Map();                 // address -> <img>
	const hdBad = new Map();                  // address -> { res, w, h }
	const hdSeen = new Map();                 // the address of a printing's small picture -> a promise of it as shades of grey (null: it could not be had)
	function hdHost(pattern) { const m = /^https?:\/\/([^\/:]+)/.exec(pattern || ""); return m ? m[1] : ""; }
	// what is to be done for the card that is being taken out: nothing ("off": not switched on, or no pictures at
	// all), nothing can be ("skip", and why), or the addresses to ask at ("wait")
	function hdPlan(view, info, group) {
		const p = core.prefs(), d = { state: "off", why: "", urls: [], at: 0, tried: [], w: 0, h: 0, img: null, from: null, loading: null, timer: 0, host: hdHost(p.hdUrl), print: null, group: group, other: null, looked: false };
		// (the larger pictures are of the Chinese cards: where the card is shown in another language's printing, none is asked for)
		if (!p.hd || !p.images || !info || !view.print || (core.langPics() && core.langPrint(view.uid, view.print))) return d;
		const print = group.find(function (x) { return x[0] === view.print[0] && x[1] === view.print[1]; });
		d.print = print;
		d.urls = hdUrls(p.hdUrl, info);
		if (!d.urls.length) { d.state = "skip"; d.why = "number"; }
		else if (!hdClear(print, group)) { d.state = "skip"; d.why = "unclear"; d.urls = []; }
		else { d.state = "wait"; d.other = hdHome(print, group, core.defaultPrint(null, view.uid)); }
		return d;
	}
	// the small picture of a printing, as shades of grey - asked for the way every card picture is, so it is the one
	// the tool has kept if it was seen before
	function hdLook(ref) {
		const url = core.imageUrl(ref);
		if (!url) return Promise.resolve(null);
		if (!hdSeen.has(url)) {
			hdSeen.set(url, new Promise(function (res) {
				const img = new Image();
				img.crossOrigin = "anonymous"; img.referrerPolicy = "no-referrer"; img.decoding = "async";
				img.onload = function () {
					try {
						const c = document.createElement("canvas");
						c.width = HD_CMP_W; c.height = HD_CMP_H;
						const g = c.getContext("2d");
						g.imageSmoothingQuality = "high";
						g.drawImage(img, 0, 0, HD_CMP_W, HD_CMP_H);
						res(hdGrey(g.getImageData(0, 0, HD_CMP_W, HD_CMP_H).data));
					} catch (e) { res(null); }
				};
				img.onerror = function () { res(null); };
				img.src = url;
			}));
			while (hdSeen.size > 40) hdSeen.delete(hdSeen.keys().next().value);
		}
		return hdSeen.get(url);
	}
	// Nothing is filed under the card's own number: is the picture of the printing the card is first shown in the
	// same one? Then that one's address is asked as well.
	function hdOther() {
		const d = S.hd, a = hdPlain(d.print, d.group), b = hdPlain(d.other, d.group);
		const more = hdUrls(core.prefs().hdUrl, core.printInfo(d.other)).filter(function (u) { return !d.urls.some(function (x) { return x.url === u.url; }); });
		d.looked = true;
		if (!more.length) { d.state = "none"; hdMark(); return; }
		Promise.all([hdLook([a[0], a[1]]), hdLook([b[0], b[1]])]).then(function (two) {
			if (S.hd !== d || !S.open || d.state !== "wait") return;               // the card has been put back meanwhile
			if (!hdAlike(two[0], two[1])) { d.tried.push({ set: more[0].set, no: more[0].no, res: "other", w: 0, h: 0 }); d.state = "none"; hdMark(); return; }
			for (const u of more) { u.other = true; d.urls.push(u); }
			hdNext();
		});
	}
	// the width of the picture the card shows now (the larger one has to be really larger than that)
	function hdShownWidth() {
		const pic = S.els ? S.els.front.querySelector(".card-img") : null;
		return pic && pic.complete && pic.naturalWidth > 0 ? pic.naturalWidth : HD_BASE_W;
	}
	function hdMark() {
		if (!S.open) return;
		const d = S.hd, tag = S.els.hd;
		S.root.dataset.hd = d.state;
		if (!tag) return;
		const text = d.state === "wait" ? T("高清图 载入中…") : (d.state === "ok" ? T("高清图 {0}×{1}", d.w, d.h) : (d.state === "none" ? T("没取到高清图") : T("这张没有高清图")));
		tag.dataset.hd = d.state;
		tag.textContent = text;
		tag.setAttribute("aria-label", T("{0}（点一下看说明）", text));
	}
	function hdKeep(url, img) {
		hdKept.delete(url); hdKept.set(url, img);
		while (hdKept.size > HD_KEEP) hdKept.delete(hdKept.keys().next().value);
	}
	function hdShow(img, a) {
		const d = S.hd;
		hdKeep(a.url, img);
		d.state = "ok"; d.w = img.naturalWidth; d.h = img.naturalHeight; d.img = img; d.from = a;
		d.tried.push({ set: a.set, no: a.no, res: "", w: d.w, h: d.h });
		img.classList.remove("ok");
		S.els.front.insertBefore(img, S.els.front.firstChild.nextSibling);          // over the card's own picture, under the foil and the light
		const on = function () { if (S.hd === d && d.img === img) img.classList.add("ok"); };
		if (typeof img.decode === "function") img.decode().then(on, on); else on();
		hdMark();
	}
	function hdNext() {
		const d = S.hd;
		if (d.at >= d.urls.length) {
			// (only where the other site has no such picture: not where it was slow, or sent something else)
			if (d.other && !d.looked && d.tried.length && d.tried.every(function (t) { return t.res === "error"; })) { hdOther(); return; }
			d.state = "none"; hdMark(); return;
		}
		const a = d.urls[d.at++];
		const kept = hdKept.get(a.url), bad = hdBad.get(a.url);
		if (kept) { hdShow(kept, a); return; }
		if (bad) { d.tried.push({ set: a.set, no: a.no, res: bad.res, w: bad.w, h: bad.h }); hdNext(); return; }
		const img = h("img", { class: "insp-hd", alt: "", draggable: "false", decoding: "async", referrerpolicy: "origin" });
		const settle = function (res) {
			if (d.loading !== img) return;                  // settled already, or the card has been put back
			clearTimeout(d.timer); d.timer = 0; d.loading = null;
			img.onload = img.onerror = null;
			if (res === "") { hdShow(img, a); return; }
			const w = img.naturalWidth || 0, hh = img.naturalHeight || 0;
			if (res === "slow") img.removeAttribute("src");
			hdBad.set(a.url, { res: res, w: w, h: hh });
			d.tried.push({ set: a.set, no: a.no, res: res, w: w, h: hh });
			hdNext();
		};
		d.loading = img;
		img.onload = function () {
			const judge = function () { settle(hdAccept(img.naturalWidth, img.naturalHeight, hdShownWidth())); };
			const pic = S.els ? S.els.front.querySelector(".card-img") : null;
			if (!pic || pic.complete) { judge(); return; }
			// the card's own picture is still on its way: how wide it is - what "larger" is measured by - is known
			// when it is there or has failed (a few seconds are waited for that, no longer)
			clearTimeout(d.timer);
			d.timer = setTimeout(judge, 4000);
			pic.addEventListener("load", judge, { once: true });
			pic.addEventListener("error", judge, { once: true });
		};
		img.onerror = function () { settle("error"); };
		d.timer = setTimeout(function () { settle("slow"); }, HD_WAIT);
		img.src = a.url;
	}
	function hdStart() {
		const d = S.hd;
		d.at = 0; d.tried = []; d.looked = false;
		hdMark();
		if (d.state === "wait") hdNext();
	}
	// the card is put back (or another is taken out): what is still on its way is let go of
	function hdStop() {
		const d = S.hd;
		if (!d) return;
		clearTimeout(d.timer); d.timer = 0;
		if (d.loading) { const img = d.loading; d.loading = null; img.onload = img.onerror = null; img.removeAttribute("src"); }
	}
	// a tap on the little label: what happened, in words - and where nothing came, one more try
	function hdTell() {
		const d = S.hd;
		if (!S.open || !d || d.state === "off") return;
		const tried = d.tried.map(function (t) { return T("{0}/{1}：{2}", t.set, t.no, hdSay(t.res, t.w, t.h)); }).join(T("；"));
		if (d.state === "ok") App.toast(T("这张大图来自 {0}（{1}/{2}{3}），{4}×{5} 像素。", d.host, d.from.set, d.from.no, d.from.other ? T("，同一张图的另一个印刷") : "", d.w, d.h), 3600);
		else if (d.state === "wait") App.toast(T("正在向 {0} 取这张卡的大图…", d.host), 2400);
		else if (d.state === "skip") App.toast(d.why === "unclear" ? T("这个编号下有几张不同的图，分不清哪一张是它，就没有去取。") : T("这张印刷没有自己的编号，没法去取大图。"), 3600);
		else {
			App.toast(T("没取到。{0}。现在再取一次。", tried), 4600);
			for (const u of d.urls) hdBad.delete(u.url);
			hdSeen.clear();                                  // (a small picture that could not be had is looked at again as well)
			d.state = "wait";
			hdStart();
		}
	}

	// ---- putting it together
	function fillBack() {
		if (!S.open) return;
		const face = S.els.back, old = face.querySelector(".insp-backart"), next = backArt("insp-backart");
		if (old) face.replaceChild(next, old); else face.insertBefore(next, face.firstChild);
	}
	function layout() {
		if (!S.open) return;
		const box = S.els.stage.getBoundingClientRect(), all = S.root.getBoundingClientRect();
		const z = fit(box.width, box.height, box.top - all.top, all.bottom - box.bottom);
		S.size = z;
		const st = S.els.card.style, tf = function (el, v) { el.style.transform = v; el.style.webkitTransform = v; };
		st.width = z.w + "px"; st.height = z.h + "px";
		st.setProperty("--fi", (z.w * 0.0533).toFixed(2) + "px");
		S.els.stage.style.perspective = Math.round(z.w * EYE) + "px";
		S.els.stage.style.webkitPerspective = S.els.stage.style.perspective;
		tf(S.els.front, "translateZ(" + (z.t / 2) + "px)");
		tf(S.els.back, "rotateY(180deg) translateZ(" + (z.t / 2) + "px)");
		// the rim: flat pieces that stand on the outline of the card, between its two sides
		clear(S.els.rim);
		for (const p of rim(z.w, z.h, z.w * 0.046, 4)) {
			const wall = h("i", { class: "insp-wall" });
			wall.style.width = p.len + "px"; wall.style.height = z.t + "px";
			wall.style.left = (p.x - p.len / 2) + "px"; wall.style.top = (p.y - z.t / 2) + "px";
			tf(wall, "rotateZ(" + p.rot + "deg) rotateX(90deg)");
			S.els.rim.appendChild(wall);
		}
		paint();
	}
	let resizeTimer = 0;
	function onResize() { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (S.motion.on) S.motion.base = null; layout(); }, 60); }

	// view: { uid, print: [collection, index] | null } - what App.cardEl takes
	function open(view, opts) {
		opts = opts || {};
		if (S.open) close(true);
		const c = core.card(view.uid);
		let info = null;
		const group = core.printsOf(view.uid);
		if (view.print) { const p = group.find(function (x) { return x[0] === view.print[0] && x[1] === view.print[1]; }); if (p) info = core.printInfo(p); }
		// what the printing is shown as: in another language that language's printing stands for it
		const shownAs = info ? App.printShown(view.uid, view.print) : null;
		const rarity = shownAs ? shownAs.rarity : "";
		const foil = info ? foilOf(rarity, core.rarityRank(rarity)) : "plain";
		const hd = hdPlan(view, info, group);
		const els = {};
		const btn = function (act, ic, label, fn, more) { return h("button", Object.assign({ type: "button", class: "insp-btn", "data-insp": act, onclick: fn }, more || {}), icon(ic), h("span", { text: label })); };
		els.front = h("div", { class: "insp-face insp-front" }, App.cardEl({ uid: view.uid, print: view.print || null }, { size: "i", key: "insp" }), foil === "plain" ? null : h("i", { class: "insp-foil" }), h("i", { class: "insp-shine" }));
		els.back = h("div", { class: "insp-face insp-back" }, h("i", { class: "insp-shine" }));
		els.rim = h("div", { class: "insp-rim" });
		els.card = h("div", { class: "insp-card foil-" + foil }, els.rim, els.back, els.front);
		els.stage = h("div", { class: "insp-stage" }, els.card);
		els.hint = h("p", { class: "insp-hint" + (S.hinted ? " gone" : ""), text: T("拖动可以转动，转过去是背面；连点两下翻面") });
		els.close = h("button", { type: "button", class: "insp-x", "aria-label": T("关闭检视"), "data-insp": "close", onclick: function () { close(); } }, icon("close"));
		els.hd = hd.state === "off" ? null : h("button", { type: "button", class: "insp-hd-tag", "data-insp": "hd", "data-hd": hd.state, onclick: hdTell });
		els.top = h("div", { class: "insp-top" },
			h("div", { class: "insp-title" }, h("b", { text: c ? c.name : T("卡牌") }),
				info ? h("span", null, rarity || !shownAs.lp ? h("span", { class: "rar " + App.rarityClass(rarity), text: App.rarityText(rarity) || "—" }) : null, h("span", Object.assign({ class: "insp-from", raw: shownAs.where }, shownAs.zh ? { lang: "zh-CN" } : {})), FOIL_ZH[foil] ? h("span", { class: "insp-kind", text: FOIL_ZH[foil] }) : null) : h("span", { text: T("文字卡面") }),
				els.hd ? h("div", { class: "insp-hdline" }, els.hd) : null),
			els.close);
		els.motion = canMotion() ? btn("motion", "phone", T("跟随手机"), toggleMotion, { "aria-pressed": "false" }) : null;
		els.bar = h("div", { class: "insp-bar" }, btn("home", "target", T("回正"), recenter), btn("flip", "flip", T("翻面"), flip), els.motion,
			btn("back", "image", T("卡背"), function () {
				const was = JSON.stringify(core.back());
				backPicker({ onClose: function () { if (S.open && JSON.stringify(core.back()) !== was && side(total().yaw) === "front") flip(); } });
			}));
		const rootEl = h("div", { class: "insp", role: "dialog", "aria-modal": "true", "aria-label": T("立体检视：{0}", c ? c.name : T("卡牌")), "data-side": "front", "data-foil": foil }, els.top, els.stage, els.hint, els.bar);
		S.root = rootEl; S.els = els; S.view = { uid: view.uid, print: view.print || null }; S.foil = foil; S.open = true; S.css = {}; S.hd = hd;
		if (App.cover) App.cover(true);                                    // (the page behind does not scroll meanwhile: ui.js)
		S.pose = { yaw: 0, pitch: 0 }; S.vel = { yaw: 0, pitch: 0 }; S.coasting = false; S.anim = null; S.drag = null; S.taps = 0; S.dir = 1; S.last = 0;
		S.hover = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0 };
		S.motion = { on: false, base: null, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, got: false, timer: 0 };
		S.onClose = opts.onClose || null;
		S.before = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
		fillBack();
		document.getElementById("layer").appendChild(rootEl);
		els.stage.addEventListener("pointerdown", down);
		els.stage.addEventListener("pointermove", move);
		els.stage.addEventListener("pointerup", up);
		els.stage.addEventListener("pointercancel", up);
		els.stage.addEventListener("lostpointercapture", function (e) { if (S.drag && e.pointerId === S.drag.id) { S.drag = null; rootEl.classList.remove("dragging"); S.pose.yaw = norm(S.pose.yaw); } });
		els.stage.addEventListener("pointerleave", leave);
		window.addEventListener("resize", onResize);
		window.addEventListener("orientationchange", onResize);
		document.addEventListener("keydown", key, true);
		layout();
		if (moves()) {
			// it comes to rest from a little to one side - which also shows that it can be turned
			S.pose = { yaw: -32, pitch: 7 };
			paint();
			S.anim = { from: { yaw: -32, pitch: 7 }, to: { yaw: 0, pitch: 0 }, t0: performance.now() + 120, ms: 760 };
			kick();
		}
		requestAnimationFrame(function () { rootEl.classList.add("in"); });
		try { els.close.focus({ preventScroll: true }); } catch (e) { /* older browsers */ }
		hdStart();
		return api;
	}
	function close(quiet) {
		if (!S.open) return;
		motionOff("");
		hdStop();
		const rootEl = S.root, done = S.onClose, before = S.before;
		S.open = false;
		if (App.cover) App.cover(false);
		if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
		clearTimeout(resizeTimer);
		window.removeEventListener("resize", onResize);
		window.removeEventListener("orientationchange", onResize);
		document.removeEventListener("keydown", key, true);
		S.root = null; S.els = null; S.drag = null; S.anim = null; S.onClose = null; S.before = null;
		rootEl.classList.add("out");
		if (quiet) rootEl.remove(); else setTimeout(function () { rootEl.remove(); }, 170);
		if (!quiet && before && before.isConnected !== false && before.focus) { try { before.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
		if (done) done();
	}

	// ---------------------------------------------------------------- choosing the back
	// a small card with a back on it: this tool's drawing, or (own) the player's picture
	function thumb(own, width) {
		const box = h("span", { class: "back-thumb" });
		box.style.width = width + "px"; box.style.height = Math.round(width / RATIO) + "px";
		box.appendChild(svgOf(backDrawing(++serial)));
		if (own) {
			const img = h("img", { class: "back-pic", alt: "", draggable: "false" });
			box.appendChild(img);
			urlOfPic().then(function (u) { if (u) { img.addEventListener("load", function () { img.classList.add("ok"); }); img.src = u; } else img.remove(); });
		}
		return box;
	}
	function nameOf() { return ownBack() ? T("我的图片") : T("自带的卡背"); }
	function backPicker(o) {
		o = o || {};
		const grid = h("div", { class: "back-grid" });
		const file = h("input", { type: "file", accept: "image/*", class: "mat-file", tabindex: "-1", "aria-hidden": "true" });
		let busy = false, sheet = null;
		const pickFile = function () { if (!busy) file.click(); };
		const tile = function (own, label, sub) {
			const b = core.back(), on = own ? (!!b.pic && b.on) : !(b.pic && b.on);
			return h("button", { type: "button", class: "back-tile" + (on ? " on" : ""), "data-back": own ? "own" : "drawn", "aria-pressed": on ? "true" : "false", onclick: function () { if (own && !core.back().pic) { pickFile(); return; } if (!useOwn(own)) App.toast(FULL, 3200, "bad"); fill(); } },
				own && !b.pic ? h("span", { class: "back-thumb back-none" }, icon("plus")) : thumb(own, 104), h("b", { text: label }), h("small", { text: sub }), on ? h("i", { class: "mat-check" }, icon("check")) : null);
		};
		const fill = function () {
			const b = core.back();
			clear(grid);
			grid.appendChild(tile(false, T("自带的"), T("这个工具自己画的")));
			grid.appendChild(tile(true, T("我的图片"), b.pic ? T("只存在这台设备上") : T("还没有，点这里上传")));
			sheet.setButtons([
				b.pic ? { label: T("删除我的图片"), kind: "ghost", onClick: function () { App.confirm(T("删除你上传的卡背图片？卡背换回工具自带的那张。"), T("删除"), true).then(function (ok) { if (ok) dropPicture().then(fill, fill); }); } } : null,
				{ label: busy ? T("正在处理图片…") : (b.pic ? T("换一张图片") : T("上传图片")), kind: "primary", grow: true, icon: "image", disabled: busy, onClick: pickFile },
			].filter(Boolean));
		};
		file.addEventListener("change", function () {
			const f = file.files && file.files[0];
			file.value = "";
			if (!f || busy) return;
			busy = true; fill();
			takeIn(f).then(function (r) {
				busy = false; if (!sheet.closed) fill();
				App.toast(r.kept ? T("卡背换好了") : T("这个浏览器不让存图片：这张卡背用到关掉页面为止"), r.kept ? 2000 : 3800);
			}, function (e) { busy = false; if (!sheet.closed) fill(); App.toast(String(e && e.message ? e.message : e), 3200, "bad"); });
		});
		sheet = App.sheet({ title: T("卡背"), sub: T("立体检视时，把卡牌翻过来看到的那一面"), className: "sheet-back",
			body: [grid, file, h("p", { class: "muted small", text: T("上传的图片按卡牌的形状从中间裁出一块，只存在这台设备的浏览器里，不会传到任何地方；导出备份时放在备份文件里。") })],
			buttons: [], onClose: function () { if (o.onClose) o.onClose(); } });
		fill();
		return sheet;
	}

	const api = { open: open, close: close, isOpen: function () { return S.open; },
		// what is on the screen, in numbers (the tests ask)
		state: function () { const t = S.open ? total() : { yaw: 0, pitch: 0 }; return { open: S.open, yaw: t.yaw, pitch: t.pitch, side: side(t.yaw), foil: S.open ? S.foil : "", motion: S.motion.on, size: S.open ? S.size : null, moving: !!(S.open && (S.anim || S.coasting || S.raf || S.drag)), view: S.open ? S.view : null,
			hd: S.open && S.hd ? { state: S.hd.state, why: S.hd.why, w: S.hd.w, h: S.hd.h, shown: !!(S.hd.img && S.hd.img.classList.contains("ok")), via: S.hd.from ? (S.hd.from.other ? "other" : "own") : "", tried: S.hd.tried.map(function (t) { return { set: t.set, no: t.no, res: t.res, w: t.w, h: t.h }; }) } : null,
			hdKept: Array.from(hdKept.keys()), hdBad: Array.from(hdBad.keys()), hdSeen: Array.from(hdSeen.keys()) }; },
		// the larger pictures that came, and the addresses nothing came from, are forgotten (the settings were changed)
		forget: function () { hdKept.clear(); hdBad.clear(); hdSeen.clear(); },
		backPicker: backPicker, thumb: thumb, nameOf: nameOf, ownBack: ownBack, takeIn: takeIn, dropPicture: dropPicture, useOwn: useOwn, backupImage: backupImage, restoreImage: restoreImage, reconcile: reconcile,
		// after "delete everything": what this file still holds of the pictures is let go of
		reset: function () { forgetUrl(); changed(); hdKept.clear(); hdBad.clear(); hdSeen.clear(); } };
	App.inspect = api;
	App.initInspect = function (c) { core = c; reconcile(); };
}
if (typeof window !== "undefined" && window.App) install(window.App);

return { RATIO: RATIO, PITCH_MAX: PITCH_MAX, THICK: THICK, TURN: TURN, TIP: TIP, norm: norm, side: side, drag: drag, coast: coast, fling: fling, ease: ease, between: between, home: home, flipped: flipped, tilt: tilt,
	shine: shine, foilOf: foilOf, FOIL_ZH: FOIL_ZH, FOIL_K: FOIL_K, foilAt: foilAt, fit: fit, EYE: EYE, REACH_W: REACH_W, REACH_H: REACH_H, FACE_H: FACE_H, MAX_W: MAX_W, rim: rim, backDrawing: backDrawing, BACK_W: BACK_W, BACK_H: BACK_H, crop: crop, keptSize: keptSize, PIC_W: PIC_W, PIC_MIN: PIC_MIN,
	hdNo: hdNo, hdStem: hdStem, hdSets: hdSets, hdUrls: hdUrls, hdClear: hdClear, hdAccept: hdAccept, hdSay: hdSay, HD_GAIN: HD_GAIN, HD_BASE_W: HD_BASE_W,
	hdPlain: hdPlain, hdHome: hdHome, hdGrey: hdGrey, hdApart: hdApart, hdAlike: hdAlike, HD_CMP_W: HD_CMP_W, HD_CMP_H: HD_CMP_H, install: install };
});
