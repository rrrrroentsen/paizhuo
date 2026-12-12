// 牌桌 · table backgrounds: the ones this file draws itself (one per type colour, and plain ones), the pictures the
// player adds, where those are kept, and the screens for choosing and adjusting a background.
// The first half needs no page (Node can test it): where a picture goes in a box, and the drawings as plain data.
if (typeof T === "undefined" && typeof require === "function") require("./i18n.js");      // Node (the tests); the browser has loaded i18n.js before this file
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.PTCGMat = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// ------------------------------------------------------------------ where a picture goes
// A picture of iw x ih in a box of W x H.   a: { fx, fy, zoom, rot, blur }
//   zoom    1 = the picture just covers the box; smaller shows more of it, down to the whole picture
//   fx, fy  along each side, from 0 to 1. A side on which the picture is larger than the box: the point of the
//           picture that sits in the middle of the box (as far as the edges allow - there is never a gap). A side
//           on which it is smaller: where it stands in the box (0 at the start, 0.5 in the middle, 1 at the end).
//   rot     quarter turns, in degrees; fx and fy speak about the picture as it stands after turning
// A blurred picture fades towards its edges, so it is laid out for a box that is a little larger all round.
const ZOOM_MAX = 5;
function axis(box, size, f) {
	if (size <= box) return (box - size) * f;
	return Math.max(box - size, Math.min(0, box / 2 - f * size));
}
function axisBack(box, size, x) {
	if (size <= box) return box - size > 0.01 ? Math.max(0, Math.min(1, x / (box - size))) : 0.5;
	return (box / 2 - Math.max(box - size, Math.min(0, x))) / size;
}
function place(W, H, iw, ih, a) {
	const rot = ((Number(a.rot) || 0) % 360 + 360) % 360;
	const turned = rot === 90 || rot === 270;
	const ew = turned ? ih : iw, eh = turned ? iw : ih;
	const pad = a.blur > 0 ? Math.ceil(a.blur * 2) : 0;
	const BW = W + 2 * pad, BH = H + 2 * pad;
	const cover = Math.max(BW / ew, BH / eh), contain = Math.min(BW / ew, BH / eh);
	const zmin = contain / cover;
	const zoom = Math.max(zmin, Math.min(ZOOM_MAX, Number(a.zoom) || 1));
	const s = cover * zoom;
	const w = ew * s, h = eh * s;
	const x = axis(BW, w, a.fx == null ? 0.5 : Number(a.fx)), y = axis(BH, h, a.fy == null ? 0.5 : Number(a.fy));
	return {
		x: x - pad, y: y - pad, w: w, h: h, rot: rot, zoom: zoom, zmin: zmin, pad: pad,
		// the element is laid out as the picture is stored and then turned about its middle
		elW: iw * s, elH: ih * s, elX: x - pad + (w - iw * s) / 2, elY: y - pad + (h - ih * s) / 2,
		// the place as it really came out, once the edges have had their say
		fx: axisBack(BW, w, x), fy: axisBack(BH, h, y),
	};
}
// the same settings after the picture was pushed by dx, dy (in the box's own pixels); also brings zoom and place
// back inside what the box allows
function shift(W, H, iw, ih, a, dx, dy) {
	const g = place(W, H, iw, ih, a);
	const o = Object.assign({}, a, { zoom: g.zoom, rot: g.rot });
	o.fx = axisBack(W + 2 * g.pad, g.w, g.x + g.pad + (dx || 0));
	o.fy = axisBack(H + 2 * g.pad, g.h, g.y + g.pad + (dy || 0));
	return o;
}
// a quarter turn clockwise that keeps the same part of the picture in the middle
function turn(W, H, iw, ih, a) {
	const o = Object.assign({}, a, { rot: (((Number(a.rot) || 0) + 90) % 360 + 360) % 360, fx: 1 - (a.fy == null ? 0.5 : a.fy), fy: a.fx == null ? 0.5 : a.fx });
	return shift(W, H, iw, ih, o, 0, 0);
}
// the drawings are made for a sheet whose shorter side is 1000 units
function view(W, H) {
	const m = Math.max(1, Math.min(W, H));
	return [Math.max(1000, Math.round(W / m * 1000)), Math.max(1000, Math.round(H / m * 1000))];
}

// ------------------------------------------------------------------ the drawings
// Every background this tool brings along is drawn here from shapes and colours (nothing is copied from anywhere, and
// there are no pictures in the package). A drawing is plain data - [tag, attributes, children] - made for the
// shape of the screen it will cover, and always the same for the same shape.
function rng(seed) {
	let a = seed >>> 0;
	return function () {
		a = (a + 0x6D2B79F5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const R1 = (n) => Math.round(n * 10) / 10;
const R2 = (n) => Math.round(n * 100) / 100;
const P = (x, y) => R1(x) + " " + R1(y);
const stop = (s) => ["stop", s[2] == null ? { offset: s[0], "stop-color": s[1] } : { offset: s[0], "stop-color": s[1], "stop-opacity": s[2] }];

function whole(g, fill) { g.add("rect", { x: 0, y: 0, width: g.w, height: g.h, fill: fill }); }
function ground(g, top, bottom) { whole(g, g.lin([[0, top], [1, bottom]], 0, 0, 0, g.h)); }
function glow(g, cx, cy, r, color, op) { whole(g, g.rad([[0, color, op], [1, color, 0]], cx, cy, r)); }
// darker towards the corners, so the middle of the table (where the cards are) reads best
function shade(g, op) { whole(g, g.rad([[0.4, "#000", 0], [1, "#000", op]], g.w / 2, g.h / 2, Math.sqrt(g.w * g.w + g.h * g.h) / 2)); }
function sparkle(g, cx, cy, s, color, op) {
	g.add("path", { d: "M" + P(cx, cy - s) + "Q" + P(cx, cy) + " " + P(cx + s, cy) + "Q" + P(cx, cy) + " " + P(cx, cy + s) + "Q" + P(cx, cy) + " " + P(cx - s, cy) + "Q" + P(cx, cy) + " " + P(cx, cy - s) + "Z", fill: color, opacity: R2(op) });
}
function dots(g, n, color, r0, r1, o0, o1) {
	for (let i = 0; i < n; i++) g.add("circle", { cx: R1(g.between(0, g.w)), cy: R1(g.between(0, g.h)), r: R1(g.between(r0, r1)), fill: color, opacity: R2(g.between(o0, o1)) });
}
// a long pointed shape from one point towards an angle (a blade of grass, a slash)
function blade(g, x, y, len, ang, wid, fill, op) {
	const tx = x + Math.cos(ang) * len, ty = y + Math.sin(ang) * len, mx = (x + tx) / 2, my = (y + ty) / 2;
	const px = -Math.sin(ang) * wid, py = Math.cos(ang) * wid;
	g.add("path", { d: "M" + P(x, y) + "Q" + P(mx + px, my + py) + " " + P(tx, ty) + "Q" + P(mx - px, my - py) + " " + P(x, y) + "Z", fill: fill, opacity: R2(op) });
}

const DRAW = {
	// ---- plain ones
	graphite: function (g) { solid(g, "#30353a", "#111315"); },
	navy: function (g) { solid(g, "#1d3f72", "#08142b"); },
	wine: function (g) { solid(g, "#66202c", "#20090d"); },
	violet: function (g) { solid(g, "#452c74", "#140c25"); },
	forest: function (g) { solid(g, "#236645", "#0a2015"); },
	dusk: function (g) { whole(g, g.lin([[0, "#211a4f"], [0.55, "#5c2b58"], [1, "#8f4835"]], 0, 0, 0, g.h)); shade(g, 0.4); },
	aurora: function (g) { whole(g, g.lin([[0, "#0c5052"], [0.5, "#1c2e6e"], [1, "#3e1c60"]], 0, 0, g.w, g.h)); shade(g, 0.4); },
	abyss: function (g) { whole(g, g.lin([[0, "#0f4f77"], [0.6, "#082942"], [1, "#030c16"]], 0, 0, 0, g.h)); shade(g, 0.3); },
	mist: function (g) { solid(g, "#e6ebed", "#a3b0b7"); },
	sand: function (g) { solid(g, "#e9dec2", "#b5a177"); },
	black: function (g) { whole(g, "#000"); },

	// ---- one per type colour
	grass: function (g) {
		ground(g, "#1d5c38", "#0b2417");
		glow(g, g.w * 0.5, g.h * 0.42, Math.max(g.w, g.h) * 0.6, "#58b874", 0.32);
		const n = Math.round(g.w * g.h / 30000);
		for (let i = 0; i < n; i++) {
			const len = g.between(170, 520);
			blade(g, g.between(-80, g.w + 80), g.between(0, g.h + 160), len, (-90 + g.between(-62, 62)) * Math.PI / 180, len * g.between(0.07, 0.15), g.pick(["#9be3a0", "#63c57c", "#c4f3b2", "#3fa862"]), g.between(0.05, 0.13));
		}
		dots(g, 46, "#e2ffd0", 2.5, 8, 0.08, 0.22);
		shade(g, 0.5);
	},
	fire: function (g) {
		ground(g, "#230a08", "#621a0d");
		glow(g, g.w * 0.5, g.h * 1.02, Math.max(g.w, g.h * 0.7), "#ff7a2e", 0.45);
		// tongues of flame in four rows, the far ones tall and dark, the near ones low and bright
		for (const L of [[0.62, "#a8231a", 0.46, 300], [0.47, "#d9481d", 0.4, 240], [0.33, "#f47a25", 0.34, 200], [0.2, "#ffb341", 0.28, 160]]) {
			const top = g.h * (1 - L[0]);
			let x = -g.between(40, 160);
			let prev = [x, g.h * (1 - L[0] * 0.45)];
			let d = "M" + P(x, g.h + 20) + "L" + P(prev[0], prev[1]);
			while (x < g.w + 200) {
				// one tongue: up along a nearly straight flank to a tip that leans, down again with a belly
				const step = L[3] * g.between(0.75, 1.45);
				const tip = [x + step * g.between(0.4, 0.72), top + g.between(-0.12, 0.2) * g.h * L[0]];
				const dip = [x + step, g.h * (1 - L[0] * g.between(0.28, 0.5))];
				const up = prev[1] - tip[1], down = dip[1] - tip[1];
				d += "C" + P(prev[0] + step * 0.04, prev[1] - up * 0.5) + " " + P(tip[0] - step * 0.3, tip[1] + up * 0.3) + " " + P(tip[0], tip[1])
					+ "C" + P(tip[0] + step * 0.06, tip[1] + down * 0.38) + " " + P(dip[0] - step * 0.34, dip[1] - down * 0.42) + " " + P(dip[0], dip[1]);
				prev = dip; x += step;
			}
			d += "L" + P(x, g.h + 20) + "Z";
			g.add("path", { d: d, fill: g.lin([[0, L[1], R2(L[2] * 0.5)], [1, L[1], L[2]]], 0, top, 0, g.h) });
		}
		for (let i = 0; i < 54; i++) { const y = g.h * Math.pow(g.r(), 1.6); g.add("circle", { cx: R1(g.between(0, g.w)), cy: R1(y), r: R1(g.between(2, 7)), fill: "#ffd9a0", opacity: R2(g.between(0.12, 0.45)) }); }
		shade(g, 0.45);
	},
	water: function (g) {
		ground(g, "#19679c", "#06182c");
		glow(g, g.w * 0.5, -g.h * 0.05, Math.max(g.w, g.h) * 0.7, "#7fd2ff", 0.32);
		const n = Math.max(7, Math.round(g.h / 190));
		for (let i = 0; i < n; i++) {
			const y = g.h * (i + 0.5) / n + g.between(-40, 40), wl = g.between(360, 640), amp = g.between(16, 40), thick = g.between(34, 90), amp2 = amp * g.between(0.5, 1.1);
			const x0 = -g.between(0, wl);
			let x = x0 + wl / 2;
			let d = "M" + P(x0, y) + "Q" + P(x0 + wl / 4, y - amp) + " " + P(x, y);
			while (x < g.w + wl) { x += wl / 2; d += "T" + P(x, y); }
			d += "L" + P(x, y + thick) + "Q" + P(x - wl / 4, y + thick + amp2) + " " + P(x - wl / 2, y + thick);
			let xb = x - wl / 2;
			while (xb > x0 + 1) { xb -= wl / 2; d += "T" + P(xb, y + thick); }
			g.add("path", { d: d + "Z", fill: g.pick(["#a8e1ff", "#6fc3f2", "#d2f1ff"]), opacity: R2(g.between(0.05, 0.12)) });
		}
		for (let i = 0; i < 30; i++) {
			const r = g.between(6, 28);
			g.add("circle", { cx: R1(g.between(0, g.w)), cy: R1(g.between(0, g.h)), r: R1(r), fill: "none", stroke: "#e4f7ff", "stroke-width": R1(Math.max(1.5, r * 0.12)), opacity: R2(g.between(0.12, 0.3)) });
		}
		shade(g, 0.45);
	},
	lightning: function (g) {
		ground(g, "#5f4c0b", "#161103");
		glow(g, g.w * 0.5, g.h * 0.45, Math.max(g.w, g.h) * 0.55, "#ffd94a", 0.22);
		let hatch = "";
		for (let x = -g.h * 0.6; x < g.w; x += 70) hatch += "M" + P(x, 0) + "L" + P(x + g.h * 0.6, g.h);
		g.add("path", { d: hatch, fill: "none", stroke: "#fff6c8", "stroke-width": 2, opacity: 0.035 });
		const bolt = function (x, y, len, width, depth) {
			const pts = [P(x, y)], end = y + len;
			let dir = g.r() < 0.5 ? -1 : 1;
			while (y < end) {
				x += dir * g.between(50, 150) + g.between(-20, 20); y += g.between(70, 170); dir = -dir;
				pts.push(P(x, y));
				if (depth < 1 && g.r() < 0.26) bolt(x, y, len * g.between(0.22, 0.4), width * 0.55, depth + 1);
			}
			g.add("polyline", { points: pts.join(" "), fill: "none", stroke: "#fff3a8", "stroke-width": R1(width * 3.2), "stroke-linejoin": "round", "stroke-linecap": "round", opacity: 0.05 });
			g.add("polyline", { points: pts.join(" "), fill: "none", stroke: "#ffe36e", "stroke-width": R1(width), "stroke-linejoin": "miter", opacity: 0.24 });
		};
		const n = Math.max(5, Math.round(g.w * g.h / 260000));
		for (let i = 0; i < n; i++) bolt(g.w * (i + g.between(0.2, 0.8)) / n, g.between(-60, g.h * 0.55), g.h * g.between(0.28, 0.55), g.between(5, 12), 0);
		dots(g, 36, "#fff6c0", 1.5, 4, 0.15, 0.5);
		shade(g, 0.5);
	},
	psychic: function (g) {
		ground(g, "#3e1d5e", "#120820");
		const far = Math.max(g.w, g.h);
		const c1 = [g.w * 0.3, g.h * 0.3], c2 = [g.w * 0.72, g.h * 0.7];
		glow(g, c1[0], c1[1], far * 0.5, "#e27ad8", 0.3);
		glow(g, c2[0], c2[1], far * 0.5, "#7a6cf0", 0.28);
		for (const c of [c1, c2]) for (let i = 1; i <= 12; i++) g.add("circle", { cx: R1(c[0]), cy: R1(c[1]), r: i * 95, fill: "none", stroke: "#f3c2ff", "stroke-width": 3, opacity: R2(0.16 - i * 0.011) });
		dots(g, 70, "#ffffff", 1.5, 4, 0.2, 0.6);
		for (let i = 0; i < 10; i++) sparkle(g, g.between(0, g.w), g.between(0, g.h), g.between(14, 34), "#ffe6ff", g.between(0.25, 0.5));
		shade(g, 0.5);
	},
	fighting: function (g) {
		ground(g, "#73421c", "#211109");
		// rock broken into facets: a grid of points, each pushed about, two triangles to a cell
		const s = 240, cols = Math.ceil(g.w / s) + 2, rows = Math.ceil(g.h / s) + 2, pt = [];
		for (let j = 0; j <= rows; j++) { pt.push([]); for (let i = 0; i <= cols; i++) pt[j].push([i * s - s / 2 + g.between(-0.34, 0.34) * s, j * s - s / 2 + g.between(-0.34, 0.34) * s]); }
		for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
			const a = pt[j][i], b = pt[j][i + 1], c = pt[j + 1][i + 1], d = pt[j + 1][i];
			const tris = g.r() < 0.5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
			for (const t of tris) g.add("path", { d: "M" + P(t[0][0], t[0][1]) + "L" + P(t[1][0], t[1][1]) + "L" + P(t[2][0], t[2][1]) + "Z", fill: g.pick(["#f0b070", "#c9773a", "#a85a26", "#5c2f12", "#e09a55"]), "fill-opacity": R2(g.between(0.05, 0.24)), stroke: "#1c0e05", "stroke-opacity": 0.3, "stroke-width": 2, "stroke-linejoin": "round" });
		}
		glow(g, g.w * 0.5, g.h * 0.45, Math.max(g.w, g.h) * 0.5, "#e58d48", 0.2);
		shade(g, 0.55);
	},
	darkness: function (g) {
		ground(g, "#1d2636", "#05070b");
		const far = Math.max(g.w, g.h);
		glow(g, g.w * 0.68, g.h * 0.3, far * 0.55, "#6352a0", 0.32);
		glow(g, g.w * 0.25, g.h * 0.8, far * 0.5, "#1f6f6f", 0.22);
		const n = Math.round(g.w * g.h / 130000);
		for (let i = 0; i < n; i++) {
			const cx = g.between(0, g.w), cy = g.between(0, g.h), r = g.between(50, 240), r2 = R1(r * g.between(1.15, 1.9));
			g.add("path", { d: "M" + P(cx, cy - r) + "A" + R1(r) + " " + R1(r) + " 0 0 1 " + P(cx, cy + r) + "A" + r2 + " " + r2 + " 0 0 0 " + P(cx, cy - r) + "Z", fill: g.pick(["#9fb4d6", "#b9a6ff", "#6f8fb8"]), opacity: R2(g.between(0.04, 0.1)), transform: "rotate(" + Math.round(g.between(0, 360)) + " " + P(cx, cy) + ")" });
		}
		for (let i = 0; i < 12; i++) { const len = g.between(300, 760); blade(g, g.between(-100, g.w), g.between(0, g.h), len, g.between(-0.5, 0.2) - Math.PI / 4, len * 0.025, "#c8b8ff", g.between(0.05, 0.11)); }
		dots(g, 44, "#dfe6ff", 1.2, 3.2, 0.15, 0.45);
		shade(g, 0.5);
	},
	metal: function (g) {
		ground(g, "#5d6a77", "#1b2127");
		whole(g, g.lin([[0, "#fff", 0], [0.42, "#fff", 0.1], [0.56, "#fff", 0.02], [1, "#fff", 0]], 0, 0, g.w, g.h));
		// plates: one six-sided outline after another, and a few of them a shade lighter or darker
		const a = 62, dx = Math.sqrt(3) * a, dy = 1.5 * a, cells = [];
		const hex = function (cx, cy) { let d = ""; for (let k = 0; k < 6; k++) { const t = (-90 + 60 * k) * Math.PI / 180; d += (k ? "L" : "M") + P(cx + (a - 3) * Math.cos(t), cy + (a - 3) * Math.sin(t)); } return d + "Z"; };
		let all = "";
		for (let j = -1; j * dy < g.h + a; j++) for (let i = -1; i * dx < g.w + dx; i++) { const cx = i * dx + (j & 1 ? dx / 2 : 0), cy = j * dy; all += hex(cx, cy); cells.push([cx, cy]); }
		g.add("path", { d: all, fill: "none", stroke: "#e6eef5", "stroke-width": 2, opacity: 0.11 });
		for (let k = Math.round(cells.length * 0.12); k > 0; k--) { const c = g.pick(cells); g.add("path", { d: hex(c[0], c[1]), fill: g.pick(["#ffffff", "#aebdca", "#0b0f13"]), opacity: R2(g.between(0.04, 0.11)) }); }
		shade(g, 0.5);
	},
	dragon: function (g) {
		whole(g, g.lin([[0, "#6e5617"], [0.55, "#2c4c35"], [1, "#0c3b3c"]], 0, 0, g.w, g.h));
		glow(g, g.w * 0.5, g.h * 0.45, Math.max(g.w, g.h) * 0.55, "#ffe08a", 0.16);
		// scales: rows of half rings, every other row moved along by half a scale
		const r = 64, row = 46, at = [];
		let all = "";
		for (let j = 0; j * row < g.h + r; j++) for (let x = -r; x < g.w + 2 * r; x += 2 * r) { const cx = x + (j & 1 ? r : 0), y = j * row; all += "M" + P(cx - r, y) + "A" + r + " " + r + " 0 0 0 " + P(cx + r, y); at.push([cx, y]); }
		g.add("path", { d: all, fill: "none", stroke: "#fff0b8", "stroke-width": 2.5, opacity: 0.13 });
		for (let k = Math.round(at.length * 0.1); k > 0; k--) { const c = g.pick(at); g.add("path", { d: "M" + P(c[0] - r, c[1]) + "A" + r + " " + r + " 0 0 0 " + P(c[0] + r, c[1]) + "Z", fill: g.pick(["#ffe9a6", "#7fd6c8", "#0a1f1c"]), opacity: R2(g.between(0.04, 0.1)) }); }
		shade(g, 0.5);
	},
	colorless: function (g) {
		ground(g, "#5a6168", "#1c1f22");
		glow(g, g.w * 0.5, g.h * 0.4, Math.max(g.w, g.h) * 0.6, "#ffffff", 0.14);
		for (let i = Math.round(g.w * g.h / 75000); i > 0; i--) g.add("circle", { cx: R1(g.between(0, g.w)), cy: R1(g.between(0, g.h)), r: R1(g.between(50, 190)), fill: "#ffffff", opacity: R2(g.between(0.025, 0.07)) });
		for (let i = 0; i < 16; i++) sparkle(g, g.between(0, g.w), g.between(0, g.h), g.between(12, 30), "#ffffff", g.between(0.2, 0.42));
		dots(g, 40, "#ffffff", 1.5, 3.5, 0.15, 0.4);
		shade(g, 0.45);
	},
};
function solid(g, inner, outer) {
	whole(g, g.rad([[0, inner], [1, outer]], g.w / 2, g.h * 0.46, Math.sqrt(g.w * g.w + g.h * g.h) * 0.62));
}
// "default" is the table as it always was; the stylesheet draws it, not this file.
const PRESETS = [
	{ key: "default", name: T("默认"), group: "plain" },
	{ key: "graphite", name: T("石墨"), group: "plain" }, { key: "navy", name: T("深蓝"), group: "plain" }, { key: "wine", name: T("酒红"), group: "plain" },
	{ key: "violet", name: T("暗紫"), group: "plain" }, { key: "forest", name: T("松绿"), group: "plain" }, { key: "dusk", name: T("暮色"), group: "plain" },
	{ key: "aurora", name: T("极光"), group: "plain" }, { key: "abyss", name: T("深海"), group: "plain" }, { key: "mist", name: T("雾白"), group: "plain" },
	{ key: "sand", name: T("沙色"), group: "plain" }, { key: "black", name: T("纯黑"), group: "plain" },
	{ key: "grass", name: T("草"), group: "type" }, { key: "fire", name: T("火"), group: "type" }, { key: "water", name: T("水"), group: "type" },
	{ key: "lightning", name: T("雷"), group: "type" }, { key: "psychic", name: T("超"), group: "type" }, { key: "fighting", name: T("斗"), group: "type" },
	{ key: "darkness", name: T("恶"), group: "type" }, { key: "metal", name: T("钢"), group: "type" }, { key: "dragon", name: T("龙"), group: "type" },
	{ key: "colorless", name: T("无色"), group: "type" },
];
const BY_KEY = Object.create(null);
PRESETS.forEach(function (p, i) { p.id = "p:" + p.key; p.seed = 7919 * (i + 3); BY_KEY[p.key] = p; });

// the drawing of one preset for a sheet of vw x vh units; uid makes the names of its colour blends unique on the page
function scene(key, vw, vh, uid) {
	const draw = DRAW[key];
	if (!BY_KEY[key] || !draw) return null;
	const defs = [], body = [], r = rng(BY_KEY[key].seed);
	let n = 0;
	const g = {
		w: vw, h: vh, r: r,
		between: function (a, b) { return a + r() * (b - a); },
		pick: function (list) { return list[Math.floor(r() * list.length) % list.length]; },
		lin: function (stops, x1, y1, x2, y2) {
			const id = uid + "-" + (n++);
			defs.push(["linearGradient", { id: id, gradientUnits: "userSpaceOnUse", x1: R1(x1), y1: R1(y1), x2: R1(x2), y2: R1(y2) }, stops.map(stop)]);
			return "url(#" + id + ")";
		},
		rad: function (stops, cx, cy, rr) {
			const id = uid + "-" + (n++);
			defs.push(["radialGradient", { id: id, gradientUnits: "userSpaceOnUse", cx: R1(cx), cy: R1(cy), r: R1(rr) }, stops.map(stop)]);
			return "url(#" + id + ")";
		},
		add: function (tag, attrs) { body.push([tag, attrs]); },
	};
	draw(g);
	return ["svg", { viewBox: "0 0 " + vw + " " + vh, preserveAspectRatio: "xMidYMid slice", focusable: "false", "aria-hidden": "true" }, [["defs", {}, defs]].concat(body)];
}

// ------------------------------------------------------------------ in the page
const PIC_SIDE = 1600;                     // a picture is kept no larger than this along its longer side
const PIC_BYTES = 600000;                  // ... and, if it can be helped, no heavier than this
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

	// ---- where the player's pictures are kept
	// In the browser's cache storage, under a name of this tool's own: there is room there, and nothing else on the
	// site is disturbed. A picture that cannot be stored (private browsing, no space) stays usable until the page is
	// closed. The addresses are only names (nothing is ever requested from them), and they do not depend on the folder
	// this tool is served from - the descriptions of the pictures do not either.
	const CACHE = "ptcgtable-mat";
	const mem = new Map();                   // id -> Blob
	const urls = new Map();                  // id -> promise of an address for <img>
	const keyOf = function (id) { return location.origin + "/ptcgtable-mat/" + id.slice(2) + ".jpg"; };
	// the store is only made when there is something to put into it; looking never creates it
	const openStore = function (make) {
		const cs = window.caches;
		if (!cs || typeof cs.open !== "function") return Promise.reject(new Error("no store"));
		if (make || typeof cs.has !== "function") return cs.open(CACHE);
		return cs.has(CACHE).then(function (there) { return there ? cs.open(CACHE) : null; });
	};
	const forget = function (id) { const p = urls.get(id); urls.delete(id); if (p) p.then(function (u) { if (u) URL.revokeObjectURL(u); }); };
	const pics = {
		// true when the picture is safely on the device
		put: function (id, blob) {
			forget(id);
			return openStore(true).then(function (c) { return c.put(keyOf(id), new Response(blob, { headers: { "content-type": blob.type || "image/jpeg" } })); })
				.then(function () { mem.delete(id); return true; }, function () { mem.set(id, blob); return false; });
		},
		get: function (id) {
			if (mem.has(id)) return Promise.resolve(mem.get(id));
			return openStore().then(function (c) { return c ? c.match(keyOf(id)) : null; }).then(function (r) { return r ? r.blob() : null; }).catch(function () { return null; });
		},
		// is it there? (get answers "no picture" when the store cannot be read; this says so instead: it rejects)
		has: function (id) {
			if (mem.has(id)) return Promise.resolve(true);
			if (!window.caches) return Promise.resolve(false);
			return openStore().then(function (c) { return c ? c.match(keyOf(id)) : null; }).then(function (r) { return !!r; });
		},
		del: function (id) {
			mem.delete(id); forget(id);
			return openStore().then(function (c) { return c ? c.delete(keyOf(id)) : false; }).catch(function () { return false; });
		},
		ids: function () {
			return openStore().then(function (c) { return c ? c.keys() : []; }).then(function (keys) {
				return keys.map(function (k) { const m = /^\/ptcgtable-mat\/([a-z0-9]{6,16})\.jpg$/.exec(new URL(k.url).pathname); return m ? "u:" + m[1] : ""; }).filter(Boolean);
			});
		},
		wipe: function () {
			mem.clear();
			for (const id of Array.from(urls.keys())) forget(id);
			return window.caches && typeof window.caches.delete === "function" ? window.caches.delete(CACHE).catch(function () { return false; }) : Promise.resolve(false);
		},
	};
	function urlOf(id) {
		if (!urls.has(id)) urls.set(id, pics.get(id).then(function (b) { return b ? URL.createObjectURL(b) : ""; }));
		return urls.get(id);
	}
	// What is described and what is really there are brought into line: a description without its picture goes
	// (the browser may have thrown the picture away), and so does a picture nothing points to.
	function reconcile() {
		if (!window.caches) { core.pruneMatImages(Array.from(mem.keys())); return Promise.resolve(); }
		return pics.ids().then(function (ids) {
			const gone = core.pruneMatImages(ids.concat(Array.from(mem.keys())));
			const known = new Set(core.mats().imgs.map(function (im) { return im.id; }));
			for (const id of ids) if (!known.has(id)) pics.del(id);
			if (gone.length && App.matChanged) App.matChanged();
		}).catch(function () { /* the store cannot be read right now: leave everything as it is */ });
	}

	// ---- taking a picture in: any size and kind the browser can open becomes a JPEG of moderate size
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
	function readPicture(file) {
		const src = URL.createObjectURL(file);
		const done = function () { URL.revokeObjectURL(src); };
		return new Promise(function (resolve, reject) {
			const img = new Image();
			img.onload = function () { resolve(img); };
			img.onerror = function () { reject(new Error(T("这张图片打不开。换一张 JPG 或 PNG 试试。"))); };
			img.src = src;
		}).then(function (img) {
			const iw = img.naturalWidth, ih = img.naturalHeight;
			if (!iw || !ih) throw new Error(T("这张图片打不开。换一张 JPG 或 PNG 试试。"));
			const k = Math.min(1, PIC_SIDE / Math.max(iw, ih));
			const w = Math.max(1, Math.round(iw * k)), hh = Math.max(1, Math.round(ih * k));
			const c = document.createElement("canvas");
			c.width = w; c.height = hh;
			const ctx = c.getContext("2d");
			ctx.fillStyle = "#101816"; ctx.fillRect(0, 0, w, hh);                 // behind a see-through picture: the table's own colour
			ctx.drawImage(img, 0, 0, w, hh);
			// its average colour, shown around the picture wherever it does not reach
			const s = document.createElement("canvas");
			s.width = 8; s.height = 8;
			const sx = s.getContext("2d");
			sx.drawImage(c, 0, 0, 8, 8);
			const px = sx.getImageData(0, 0, 8, 8).data;
			let r = 0, gg = 0, b = 0;
			for (let i = 0; i < px.length; i += 4) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; }
			const hex = function (v) { return ("0" + Math.max(0, Math.min(255, Math.round(v / 64))).toString(16)).slice(-2); };
			const avg = "#" + hex(r) + hex(gg) + hex(b);
			return toBlob(c, 0.84).then(function (blob) { return blob.size > PIC_BYTES ? toBlob(c, 0.7) : blob; }).then(function (blob) { return { blob: blob, w: w, h: hh, avg: avg }; });
		}).then(function (v) { done(); return v; }, function (e) { done(); throw e; });
	}
	// a picture chosen by the player: read, described, stored; resolves with { id, kept }
	function takeIn(file, wantId) {
		if (core.mats().imgs.length >= core.MAT_MAX) return Promise.reject(new Error(T("最多存 {0} 张。先删掉一张再上传。", core.MAT_MAX)));
		return readPicture(file).then(function (p) {
			const id = core.addMatImage({ id: wantId, w: p.w, h: p.h, avg: p.avg });
			if (!id) throw new Error(FULL);
			return pics.put(id, p.blob).then(function (kept) { return { id: id, kept: kept }; });
		});
	}

	// ---- drawing a background into a box of W x H pixels (the table, a small picture in the chooser, the adjusting screen)
	// opt.adj: settings to show instead of the stored ones;  opt.k: how much smaller this box is than the real table
	function paint(box, id, W, H, opt) {
		opt = opt || {};
		clear(box);
		box.style.backgroundColor = "";
		const pre = id.charAt(0) === "p" ? BY_KEY[id.slice(2)] : null;
		const im = id.charAt(0) === "u" ? core.mats().imgs.find(function (x) { return x.id === id; }) : null;
		let adj = opt.adj || core.matAdj(id);
		const k = opt.k || 1;
		let img = null, dim = null;
		const geom = function () {
			if (!img) return;
			const g = place(W, H, im.w, im.h, { fx: adj.fx, fy: adj.fy, zoom: adj.zoom, rot: adj.rot, blur: adj.blur * k });
			const st = img.style;
			st.left = g.elX.toFixed(2) + "px"; st.top = g.elY.toFixed(2) + "px"; st.width = g.elW.toFixed(2) + "px"; st.height = g.elH.toFixed(2) + "px";
			st.transform = g.rot ? "rotate(" + g.rot + "deg)" : "";
			const blur = adj.blur > 0 ? "blur(" + (adj.blur * k).toFixed(2) + "px)" : "";
			st.webkitFilter = blur; st.filter = blur;
		};
		const shadeIt = function () {
			if (adj.dim > 0.001) {
				if (!dim) { dim = h("i", { class: "mat-dim" }); box.appendChild(dim); }
				dim.style.opacity = String(adj.dim); dim.hidden = false;
			} else if (dim) dim.hidden = true;
		};
		if (im) {
			box.style.backgroundColor = im.avg;
			img = h("img", { class: "mat-img", alt: "", draggable: "false", decoding: "async" });
			box.appendChild(img);
			geom();
			urlOf(id).then(function (u) { if (u) img.src = u; else img.remove(); });
		} else if (pre && DRAW[pre.key]) {
			const v = view(W, H);
			box.appendChild(svgOf(scene(pre.key, v[0], v[1], "mat" + (++serial))));
		} else {
			box.dataset.mat = "";                                  // the table as it always was
			return { shown: false, update: function () {} };
		}
		shadeIt();
		box.dataset.mat = id;
		return { shown: true, update: function (a) { adj = a; geom(); shadeIt(); } };
	}
	function nameOf(id) {
		if (id.charAt(0) === "u") {
			const list = core.mats().imgs.slice().sort(function (a, b) { return a.t - b.t || (a.id < b.id ? -1 : 1); });
			const i = list.findIndex(function (im) { return im.id === id; });
			return i < 0 ? T("图片") : T("图片 {0}", i + 1);
		}
		const p = BY_KEY[id.slice(2)];
		return p ? p.name : T("默认");
	}
	// small pictures have the shape of this screen, within reason
	function thumbSize(width) {
		const a = Math.max(0.5625, Math.min(1.6, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight)));
		return [width, Math.round(width / a)];
	}
	function thumb(id, tw, th) {
		const box = h("span", { class: "mat-box mat-thumb", style: { width: tw + "px", height: th + "px" } });
		if (!paint(box, id, tw, th, { k: tw / Math.max(1, window.innerWidth) }).shown) box.classList.add("mat-plain");      // the table as it always was
		return box;
	}
	function changed() { if (App.matChanged) App.matChanged(); }
	const FULL = T("没有存下来：这台设备给这个网站的空间满了。");

	// ---- choosing
	// o.deck: the deck whose own background can be chosen here as well;  o.own: start with that;  o.onClose
	App.matPicker = function (o) {
		o = o || {};
		const deckId = o.deck == null ? null : Number(o.deck);
		let scope = deckId != null && (o.own || core.matOf(deckId).own) ? "deck" : "all";
		let busy = false;
		const body = h("div", { class: "mat-pick" });
		const fileInput = h("input", { type: "file", accept: "image/*", class: "mat-file", tabindex: "-1", "aria-hidden": "true" });
		const sheet = App.sheet({ title: T("牌桌背景"), className: "sheet-tall sheet-mat", body: [body, fileInput], onClose: function (why) { if (o.onClose) o.onClose(why); } });
		const pick = function (id) {
			const kept = scope === "deck" ? core.setMat(id, deckId) : core.setMat(id == null ? "p:default" : id);
			if (!kept) App.toast(FULL, 3200, "bad");
			changed(); fill();
		};
		function fill() {
			if (sheet.closed) return;
			const at = sheet.body.scrollTop;
			draw();
			sheet.body.scrollTop = at;
		}
		function draw() {
			clear(body);
			const st = core.mats();
			const bodyW = Math.max(220, (sheet.body.clientWidth || Math.min(window.innerWidth, 680)) - 32);
			const cols = bodyW < 420 ? 4 : (bodyW < 620 ? 5 : 6);
			const size = thumbSize(Math.floor((bodyW - (cols - 1) * 8) / cols)), tw = size[0], th = size[1];
			const own = deckId != null ? (st.decks[String(deckId)] || null) : null;
			const now = scope === "deck" ? own : (st.cur || "p:default");
			if (deckId != null) {
				body.appendChild(h("div", { class: "seg mat-scope", role: "radiogroup", "aria-label": T("用在哪里") },
					h("button", { type: "button", class: "seg-item" + (scope === "all" ? " on" : ""), role: "radio", "aria-checked": scope === "all" ? "true" : "false", onclick: function () { scope = "all"; fill(); } }, T("所有对局")),
					h("button", { type: "button", class: "seg-item" + (scope === "deck" ? " on" : ""), role: "radio", "aria-checked": scope === "deck" ? "true" : "false", onclick: function () { scope = "deck"; fill(); } }, T("只这副卡组"))));
				body.appendChild(h("p", { class: "muted small", text: scope === "deck"
					? T("只管「{0}」：你用这副卡组对战时，牌桌换成这里选的背景。", App.deckName(deckId))
					: (own ? T("这是其他卡组用的背景。「{0}」已经单独配了一张，不跟着这里变。", App.deckName(deckId)) : T("每一局都用这里选的背景，除非那副卡组单独配了一张。")) }));
			}
			const tile = function (id, name, on, cls) {
				const b = h("button", { type: "button", class: "mat-tile" + (on ? " on" : "") + (cls ? " " + cls : ""), "data-mat": id == null ? "follow" : id, "aria-pressed": on ? "true" : "false", style: { width: tw + "px" }, onclick: function () { pick(id); } },
					thumb(id == null ? (st.cur || "p:default") : id, tw, th), h("span", { class: "mat-name", text: name }));
				if (on) b.appendChild(h("span", { class: "mat-check" }, icon("check")));
				return b;
			};
			const group = function (title, note, tiles) {
				body.appendChild(h("div", { class: "mat-group" }, h("h3", { text: title }), note ? h("span", { text: note }) : null));
				body.appendChild(h("div", { class: "mat-grid" }, tiles));
			};
			if (scope === "deck") group(T("这副卡组"), "", [tile(null, T("跟随全局"), own == null, "mat-follow")]);
			const add = h("button", { type: "button", class: "mat-tile mat-add", style: { width: tw + "px" }, onclick: function () {
				if (busy) return;
				if (core.mats().imgs.length >= core.MAT_MAX) { App.toast(T("最多存 {0} 张。先删掉一张再上传。", core.MAT_MAX), 2800, "bad"); return; }
				fileInput.click();
			} }, h("span", { class: "mat-thumb", style: { width: tw + "px", height: th + "px" } }, icon("plus"), h("small", { text: T("上传图片") })), h("span", { class: "mat-name", text: T("选一张图") }));
			group(T("我的图片"), st.imgs.length + " / " + core.MAT_MAX, [add].concat(st.imgs.map(function (im) { return tile(im.id, nameOf(im.id), now === im.id); })));
			group(T("属性"), "", PRESETS.filter(function (p) { return p.group === "type"; }).map(function (p) { return tile(p.id, p.name, now === p.id); }));
			group(T("纯色"), "", PRESETS.filter(function (p) { return p.group === "plain"; }).map(function (p) { return tile(p.id, p.name, now === p.id); }));
			const edit = now == null ? (st.cur || "p:default") : now;
			sheet.setButtons([
				{ label: edit.charAt(0) === "u" ? T("调整这张图片") : T("调整暗度"), kind: "plain", disabled: edit === "p:default", onClick: function () { App.matEdit(edit, { onDone: fill }); } },
				{ label: T("完成"), kind: "primary", grow: true, onClick: function (s) { s.close(); } },
			]);
		}
		fileInput.addEventListener("change", function () {
			const f = fileInput.files && fileInput.files[0];
			fileInput.value = "";
			if (!f || busy) return;
			busy = true;
			const t = App.toast(T("正在处理图片…"), 30000);
			takeIn(f).then(function (r) {
				t.remove(); busy = false;
				if (!r.kept) App.toast(T("图片可以先用着，但这个浏览器没有让它存下来，关掉页面就没了。"), 4200, "bad");
				pick(r.id);                                            // use it straight away ...
				App.matEdit(r.id, { onDone: fill });                   // ... and let the player put it where it looks right
			}, function (e) { t.remove(); busy = false; App.toast(String(e && e.message ? e.message : e), 3600, "bad"); });
		});
		fill();
		return sheet;
	};

	// ---- adjusting: a small copy of this screen with the table sketched on it
	App.matEdit = function (id, o) {
		o = o || {};
		const isPic = id.charAt(0) === "u";
		const im = isPic ? core.mats().imgs.find(function (x) { return x.id === id; }) : null;
		if ((isPic && !im) || id === "p:default") return null;
		const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
		let adj = core.matAdj(id);
		if (isPic) adj = shift(W, H, im.w, im.h, adj, 0, 0);
		let k = 1;
		const frame = h("div", { class: "mat-frame" + (isPic ? " can-move" : "") });
		const stage = h("div", { class: "mat-stage", style: { width: W + "px", height: H + "px" } });
		const box = h("div", { class: "mat-box mat-stagebox" });
		const sketch = App.tableSketch ? App.tableSketch(W, H) : null;
		stage.appendChild(box);
		if (sketch) stage.appendChild(sketch);
		frame.appendChild(stage);
		const shown = paint(box, id, W, H, { adj: adj });
		const ctl = h("div", { class: "mat-ctl" });
		const range = function (label, max, read, write, fmt) {
			const out = h("output");
			const input = h("input", { type: "range", class: "range", min: "0", max: String(max), step: "1", "aria-label": label });
			const sync = function () { const v = read(); input.value = String(v); out.textContent = fmt(v); };
			input.addEventListener("input", function () { write(Number(input.value)); out.textContent = fmt(Number(input.value)); shown.update(adj); });
			ctl.appendChild(h("label", { class: "mat-range" }, h("span", { text: label }), input, out));
			sync();
			return sync;
		};
		const pct = function (v) { return v + "%"; };
		const syncs = [];
		if (isPic) {
			// the slider runs evenly from "the whole picture" to five times "just covers"
			syncs.push(range(T("大小"), 100,
				function () { const g = place(W, H, im.w, im.h, adj); return g.zmin >= ZOOM_MAX ? 0 : Math.round(100 * Math.log(g.zoom / g.zmin) / Math.log(ZOOM_MAX / g.zmin)); },
				function (v) { const g = place(W, H, im.w, im.h, adj); adj = shift(W, H, im.w, im.h, Object.assign({}, adj, { zoom: g.zmin * Math.pow(ZOOM_MAX / g.zmin, v / 100) }), 0, 0); },
				function () { return Math.round(place(W, H, im.w, im.h, adj).zoom * 100) + "%"; }));          // 100% = just covers the screen
		}
		syncs.push(range(T("暗度"), 80, function () { return Math.round(adj.dim * 100); }, function (v) { adj = Object.assign({}, adj, { dim: v / 100 }); }, pct));
		if (isPic) syncs.push(range(T("模糊"), 12, function () { return Math.round(adj.blur); }, function (v) { adj = shift(W, H, im.w, im.h, Object.assign({}, adj, { blur: v }), 0, 0); }, function (v) { return String(v); }));
		const show = function () { shown.update(adj); for (const f of syncs) f(); };
		const tools = h("div", { class: "btn-row mat-tools" });
		if (isPic) {
			tools.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { adj = turn(W, H, im.w, im.h, adj); show(); } }, T("转 90°")));
			tools.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { adj = shift(W, H, im.w, im.h, Object.assign({}, adj, { zoom: 1, fx: 0.5, fy: 0.5 }), 0, 0); show(); } }, T("铺满")));
			tools.appendChild(h("button", { type: "button", class: "btn btn-plain btn-sm", onclick: function () { adj = shift(W, H, im.w, im.h, Object.assign({}, adj, { zoom: 0.01, fx: 0.5, fy: 0.5 }), 0, 0); show(); } }, T("看全图")));
		}
		if (sketch) {
			const sw = h("input", { type: "checkbox", class: "switch", checked: true, "aria-label": T("显示牌桌示意") });
			sw.addEventListener("change", function () { sketch.hidden = !sw.checked; });
			tools.appendChild(h("label", { class: "mat-sk-switch" }, h("span", { text: T("示意") }), sw));
		}
		// one finger (or the mouse) moves the picture, two fingers or the wheel change its size
		const pts = new Map();
		let from = null;
		const anchor = function () { from = pts.size ? { adj: adj, list: Array.from(pts.values()).map(function (p) { return { x: p.x, y: p.y }; }) } : null; };
		const mid = function (l) { return { x: (l[0].x + l[l.length - 1].x) / 2, y: (l[0].y + l[l.length - 1].y) / 2 }; };
		const span = function (l) { return Math.sqrt(Math.pow(l[0].x - l[1].x, 2) + Math.pow(l[0].y - l[1].y, 2)); };
		if (isPic) {
			frame.addEventListener("pointerdown", function (e) {
				e.preventDefault();
				try { frame.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
				pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
				anchor();
			});
			frame.addEventListener("pointermove", function (e) {
				if (!pts.has(e.pointerId) || !from) return;
				pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
				const now = Array.from(pts.values());
				if (now.length !== from.list.length) { anchor(); return; }
				let base = from.adj;
				if (now.length >= 2 && span(from.list) > 8) base = shift(W, H, im.w, im.h, Object.assign({}, base, { zoom: place(W, H, im.w, im.h, base).zoom * span(now) / span(from.list) }), 0, 0);
				const a = mid(from.list), b = mid(now);
				adj = shift(W, H, im.w, im.h, base, (b.x - a.x) / k, (b.y - a.y) / k);
				show();
			});
			const end = function (e) { pts.delete(e.pointerId); anchor(); };
			frame.addEventListener("pointerup", end);
			frame.addEventListener("pointercancel", end);
			frame.addEventListener("wheel", function (e) {
				e.preventDefault();
				adj = shift(W, H, im.w, im.h, Object.assign({}, adj, { zoom: place(W, H, im.w, im.h, adj).zoom * Math.exp(-e.deltaY * 0.0015) }), 0, 0);
				show();
			}, { passive: false });
		}
		const finish = function (s) { s.close(); if (o.onDone) o.onDone(); };
		const buttons = [];
		if (isPic) buttons.push({ label: T("删除"), kind: "danger", onClick: function (s) {
			App.confirm(T("删除这张图片？用着它的地方会换回默认的牌桌。"), T("删除"), true).then(function (ok) {
				if (!ok) return;
				pics.del(id); core.removeMatImage(id); changed(); finish(s);
			});
		} });
		buttons.push({ label: T("复位"), kind: "plain", onClick: function () {
			adj = isPic ? shift(W, H, im.w, im.h, { dim: 0.2, blur: 0, fx: 0.5, fy: 0.5, zoom: 1, rot: 0 }, 0, 0) : { dim: 0 };
			show();
		} });
		buttons.push({ label: T("保存"), kind: "primary", grow: true, onClick: function (s) { if (!core.setMatAdj(id, adj)) App.toast(FULL, 3200, "bad"); changed(); finish(s); } });
		const sheet = App.sheet({ title: isPic ? T("调整图片") : T("调整「{0}」", nameOf(id)), sub: isPic ? T("拖动图片摆位置，两指或滑条改大小。白框是放卡牌的地方。") : "", className: "sheet-tall sheet-matedit",
			body: [frame, tools, ctl], buttons: buttons });
		// the copy of the screen is as large as the sheet has room for
		// (on a short screen it is kept lower, so that the sliders under it need no scrolling)
		const bw = Math.max(160, (sheet.body.clientWidth || Math.min(W, 680)) - 32), maxH = Math.max(170, Math.min(H * (H < 700 ? 0.34 : 0.44), 440));
		k = Math.min(bw / W, maxH / H);
		frame.style.width = (W * k).toFixed(1) + "px"; frame.style.height = (H * k).toFixed(1) + "px";
		stage.style.transform = "scale(" + k.toFixed(5) + ")";
		return sheet;
	};

	// ---- backups: the pictures travel in the backup file as text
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
	// { id: "data:image/jpeg;base64,..." } for every picture that is on this device
	function backupImages() {
		const ids = core.mats().imgs.map(function (im) { return im.id; });
		return Promise.all(ids.map(function (id) { return pics.get(id).then(function (b) { return b ? asText(b) : ""; }).catch(function () { return ""; }); })).then(function (list) {
			const out = {};
			list.forEach(function (t, i) { if (t) out[ids[i]] = t; });
			return out;
		});
	}
	// After core.importBackup: puts back the pictures the backup carries (each is opened and saved again, like a
	// picture the player picks), then drops every description whose picture did not arrive. Resolves with how many
	// pictures are on the device afterwards.
	function restoreImages(obj, mode) {
		const src = obj && obj.matImages && typeof obj.matImages === "object" ? obj.matImages : {};
		const first = mode === "replace" ? pics.wipe() : Promise.resolve();
		return first.then(function () { return pics.ids().catch(function () { return []; }); }).then(function (have) {
			const here = new Set(have.concat(Array.from(mem.keys())));
			let chain = Promise.resolve();
			for (const im of core.mats().imgs) {
				if (here.has(im.id)) continue;                         // already on this device
				const blob = Object.prototype.hasOwnProperty.call(src, im.id) ? fromText(src[im.id]) : null;
				if (!blob) continue;
				chain = chain.then(function () { return readPicture(blob); }).then(function (p) {
					if (p.w !== im.w || p.h !== im.h) return null;       // not the picture that was described
					return pics.put(im.id, p.blob);
				}).catch(function () { return null; });
			}
			return chain;
		}).then(function () { return reconcile(); }).then(function () { changed(); return core.mats().imgs.length; });
	}

	App.mat = { PRESETS: PRESETS, paint: paint, thumb: thumb, thumbSize: thumbSize, nameOf: nameOf, pics: pics, takeIn: takeIn, backupImages: backupImages, restoreImages: restoreImages, reconcile: reconcile,
		wipe: function () { return pics.wipe(); } };
	App.initMat = function (c) { core = c; reconcile(); };
}
if (typeof window !== "undefined" && window.App) install(window.App);

return { PRESETS: PRESETS, place: place, shift: shift, turn: turn, view: view, scene: scene, ZOOM_MAX: ZOOM_MAX, install: install };
});
