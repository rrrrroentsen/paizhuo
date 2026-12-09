// GD runtime: the small subset of Godot's built-in types and functions that the
// transpiled rules engine needs, implemented in plain JavaScript.
// Part of a personal PTCG practice tool; the engine code it runs is derived from
// PtcgDeckAgent (Apache-2.0). This file itself is original work.
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.GD = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const $ = {};
const hasOwn = Object.prototype.hasOwnProperty;
function aliasObj(o) { for (const k of Object.keys(o)) if (typeof o[k] === "function" && k[0] !== "$") o["$" + k] = o[k]; }

// ------------------------------------------------------------------ config / sinks
$.config = {
	print: null,          // function(text) or null -> console.log
	error: null,          // function(text)
	warning: null,
	strictUnknown: false,
};
$.logs = { errors: [], warnings: [], script: [] };
function emit(kind, text) {
	if (kind === "script") { if ($.logs.script.length < 2000) $.logs.script.push(text); kind = "error"; }
	const sink = $.config[kind];
	if (sink) { sink(text); return; }
	if (kind === "print") { if (typeof console !== "undefined") console.log(text); return; }
	const bucket = kind === "error" ? $.logs.errors : $.logs.warnings;
	if (bucket.length < 2000) bucket.push(text);
}

// ------------------------------------------------------------------ class registry
$.C = {};
$.P = {};
const entries = new Map();
function materialize(e) {
	if (!e.done) {
		if (e.busy) throw new Error("gd: cyclic class definition " + e.path);
		e.busy = true;
		try { e.value = e.factory(); } finally { e.busy = false; }
		e.done = true;
	}
	return e.value;
}
function lazyProp(obj, key, e) {
	Object.defineProperty(obj, key, {
		configurable: true, enumerable: true,
		get() {
			const v = materialize(e);
			Object.defineProperty(obj, key, { value: v, configurable: true, enumerable: true, writable: true });
			return v;
		},
		set(v) { Object.defineProperty(obj, key, { value: v, configurable: true, enumerable: true, writable: true }); },
	});
}
$.def = function (name, path, factory) {
	const e = { name, path, factory, done: false, busy: false, value: null };
	entries.set(path, e);
	lazyProp($.P, path, e);
	if (name) lazyProp($.C, name, e);
};
$.hasScript = function (path) { return entries.has(path); };
$.scriptPaths = function () { return Array.from(entries.keys()); };
$.lz = function (K, name, value) {
	Object.defineProperty(K, name, { value, configurable: true, writable: true, enumerable: false });
	return value;
};
$.sv = function (K, name, init) {
	let v, done = false;
	Object.defineProperty(K, name, {
		configurable: true, enumerable: false,
		get() { if (!done) { done = true; v = init(); } return v; },
		set(x) { done = true; v = x; },
	});
};
$.fin = function (K, name, path, meta) {
	K.$gdname = name || "";
	K.$path = path;
	K.resource_path = path;
	K.$consts = meta.c;
	const proto = K.prototype;
	for (const n of meta.c) {
		if (!hasOwn.call(proto, n)) Object.defineProperty(proto, n, { configurable: true, get() { return K[n]; } });
	}
	for (const n of meta.v) {
		if (!hasOwn.call(proto, n)) Object.defineProperty(proto, n, { configurable: true, get() { return K[n]; }, set(x) { K[n] = x; } });
	}
	for (const n of meta.f) {
		if (!hasOwn.call(proto, n)) Object.defineProperty(proto, n, { configurable: true, writable: true, value: function (...a) { return K[n](...a); } });
	}
};
$.unresolved = function (name) {
	throw new Error("gd: unresolved identifier '" + name + "'");
};

// resources that are not scripts (scenes, textures ...) load as inert stubs
class ResourceStub {
	constructor(path) { this.resource_path = path; }
	instantiate() { return null; }
	$instantiate() { return null; }
}
$.ResourceStub = ResourceStub;
$.missingScripts = new Set();
$.load = function (path) {
	if (typeof path !== "string") return null;
	if (entries.has(path)) return $.P[path];
	if (path.endsWith(".gd")) { $.missingScripts.add(path); return null; }
	if ($.vfs.has(path)) return new ResourceStub(path);
	return null;
};

// ------------------------------------------------------------------ dictionary
const DICT_PASSTHROUGH = new Set(["toString", "valueOf", "toJSON", "constructor"]);
const DH = {
	get(t, p) {
		if (typeof p === "symbol") return t[p];
		if (p.charCodeAt(0) === 36 /* $ */) return t[p];
		const v = t.$m.get(p);
		if (v !== undefined) return v;
		if (DICT_PASSTHROUGH.has(p)) return t[p];
		return null;
	},
	set(t, p, v) {
		if (typeof p === "symbol" || p.charCodeAt(0) === 36) t[p] = v;
		else t.$m.set(p, v);
		return true;
	},
	has(t, p) { return (typeof p === "string" && t.$m.has(p)) || p in t; },
	deleteProperty(t, p) { t.$m.delete(p); return true; },
};
const ARRKEY = String.fromCharCode(1) + "arr:";
function dkey(k) {
	// arrays used as dictionary keys compare by value in Godot
	if (Array.isArray(k)) return ARRKEY + JSON.stringify(k.map(dkeyPart));
	return k;
}
function dkeyPart(x) { return (x !== null && typeof x === "object") ? ("#" + $.instance_id(x)) : x; }
class GDDictionary {
	constructor(pairs) {
		this.$m = new Map();
		this.$ro = false;
		if (pairs) for (let i = 0; i < pairs.length; i++) this.$m.set(dkey(pairs[i][0]), pairs[i][1]);
		return new Proxy(this, DH);
	}
	$get(k, d = null) { const v = this.$m.get(dkey(k)); return v === undefined ? d : v; }
	$set(k, v) { this.$m.set(dkey(k), v); return true; }
	$has(k) { return this.$m.has(dkey(k)); }
	$has_all(keys) { for (const k of keys) if (!this.$m.has(dkey(k))) return false; return true; }
	$keys() { return Array.from(this.$m.keys(), undkey); }
	$values() { return Array.from(this.$m.values()); }
	$size() { return this.$m.size; }
	$is_empty() { return this.$m.size === 0; }
	$erase(k) { return this.$m.delete(dkey(k)); }
	$clear() { this.$m.clear(); }
	$duplicate(deep = false) {
		const d = new GDDictionary();
		for (const [k, v] of this.$m) d.$m.set(k, deep ? deepCopy(v) : v);
		return d;
	}
	$merge(other, overwrite = false) {
		if (!other) return;
		for (const [k, v] of other.$m) if (overwrite || !this.$m.has(k)) this.$m.set(k, v);
	}
	$merged(other, overwrite = false) { const d = this.$duplicate(); d.$merge(other, overwrite); return d; }
	$find_key(value) { for (const [k, v] of this.$m) if ($.eq(v, value)) return undkey(k); return null; }
	$get_or_add(k, d = null) { const kk = dkey(k); if (!this.$m.has(kk)) this.$m.set(kk, d); return this.$m.get(kk); }
	$hash() { let h = 5381; for (const [k, v] of this.$m) h = ((h * 33) ^ $.hash(k) ^ ($.hash(v) * 31)) >>> 0; return h; }
	$assign(other) { this.$m.clear(); for (const [k, v] of other.$m) this.$m.set(k, v); }
	$sort() { const e = Array.from(this.$m.entries()).sort((a, b) => $.cmp(a[0], b[0])); this.$m.clear(); for (const [k, v] of e) this.$m.set(k, v); }
	$make_read_only() { this.$ro = true; }
	$is_read_only() { return this.$ro; }
	$recursive_equal(o) { return $.eq(this, o); }
	$is_typed() { return false; }
	toJSON() { const o = {}; for (const [k, v] of this.$m) o[String(k)] = v; return o; }
	toString() { return $.str(this); }
}
function undkey(k) {
	if (typeof k === "string" && k.charCodeAt(0) === 1 && k.startsWith(ARRKEY)) return JSON.parse(k.slice(5));
	return k;
}
$.GDDictionary = GDDictionary;
$.dict = function (pairs) { return new GDDictionary(pairs); };
$.Dictionary = function (src) { return src instanceof GDDictionary ? src.$duplicate() : new GDDictionary(); };
$.mkenum = function (pairs) { return new GDDictionary(pairs); };
$.fromJS = function (v) {
	// plain JSON-like JS value -> GD value (objects become dictionaries)
	if (Array.isArray(v)) return v.map($.fromJS);
	if (v !== null && typeof v === "object" && !(v instanceof GDDictionary) && Object.getPrototypeOf(v) === Object.prototype) {
		const d = new GDDictionary();
		for (const k of Object.keys(v)) d.$m.set(k, $.fromJS(v[k]));
		return d;
	}
	return v === undefined ? null : v;
};
$.toJS = function (v, depth = 0) {
	if (depth > 64) return null;
	if (Array.isArray(v)) return v.map((x) => $.toJS(x, depth + 1));
	if (v instanceof GDDictionary) {
		const o = {};
		for (const [k, x] of v.$m) o[String(k)] = $.toJS(x, depth + 1);
		return o;
	}
	return v === undefined ? null : v;
};
function deepCopy(v) {
	if (Array.isArray(v)) return v.map(deepCopy);
	if (v instanceof GDDictionary) return v.$duplicate(true);
	return v;
}

// ------------------------------------------------------------------ core operators
$.isDict = (x) => x instanceof GDDictionary;
$.isArr = (x) => Array.isArray(x);
$.isStr = (x) => typeof x === "string";
$.isInt = (x) => typeof x === "number" && Number.isInteger(x);
$.isFloat = (x) => typeof x === "number";
$.isCallable = (x) => typeof x === "function" && !isClass(x);
$.isObj = (x) => x instanceof GDObject;
$.isSignal = (x) => x instanceof Signal;
function isClass(f) { return typeof f === "function" && f.prototype instanceof GDObject; }
$.isNative = function (x, name) {
	if (name === "Script" || name === "GDScript") return isClass(x);
	const K = natives[name];
	if (K) return x instanceof K;
	if (name === "RandomNumberGenerator") return x instanceof Rng;
	if (name === "WeakRef") return x instanceof GDWeakRef;
	if (name === "FileAccess") return x instanceof GDFile;
	if (name === "DirAccess") return x instanceof GDDir;
	if (name === "RegEx" || name === "HashingContext" || name === "Mutex" || name === "JSON") { const R = $[name]; return typeof R === "function" && x instanceof R; }
	if (name === "Vector2" || name === "Vector2i") return x instanceof Vector2;
	if (name === "Color") return x instanceof Color;
	if (name === "Script" || name === "GDScript") return isClass(x);
	return false;
};
$.as = function (x, K) { return (K && x instanceof K) ? x : null; };
$.asNative = function (x, name) { return $.isNative(x, name) ? x : null; };
$.asT = function (x, name) {
	switch (name) {
		case "int": return typeof x === "number" ? Math.trunc(x) : (x === true ? 1 : (x === false ? 0 : (typeof x === "string" ? $.int(x) : x)));
		case "float": return typeof x === "number" ? x : (x === true ? 1 : (x === false ? 0 : (typeof x === "string" ? $.float(x) : x)));
		case "String": case "StringName": case "NodePath": return typeof x === "string" ? x : (x == null ? x : $.str(x));
		case "bool": return x == null ? x : $.t(x);
		case "Array": return Array.isArray(x) ? x : null;
		case "Dictionary": return x instanceof GDDictionary ? x : null;
		case "Callable": return typeof x === "function" ? x : null;
		case "Object": case "RefCounted": case "Resource": return x instanceof GDObject ? x : null;
		case "Signal": return x instanceof Signal ? x : null;
		default: return (name && name.startsWith("Packed")) ? (Array.isArray(x) ? x : null) : x;
	}
};
$.t = function (x) {
	if (x === true) return true;
	if (x === false || x == null || x === 0 || x === "") return false;
	if (typeof x === "object") {
		if (Array.isArray(x)) return x.length > 0;
		if (x instanceof GDDictionary) return x.$m.size > 0;
		if (x instanceof Vector2) return x.x !== 0 || x.y !== 0;
		return true;
	}
	if (typeof x === "function") return x !== NULL_CALLABLE;
	return true;
};
$.eq = function eq(a, b) {
	if (a === b) return true;
	if (a == null || b == null) return a == b;
	const ta = typeof a;
	if (ta !== "object" && ta !== "function") return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false;
		return true;
	}
	if (a instanceof GDDictionary) {
		if (!(b instanceof GDDictionary) || a.$m.size !== b.$m.size) return false;
		for (const [k, v] of a.$m) {
			if (!b.$m.has(k)) return false;
			if (!eq(v, b.$m.get(k))) return false;
		}
		return true;
	}
	if (ta === "function" && typeof b === "function") {
		return a.$o !== undefined && a.$o === b.$o && a.$n === b.$n && a.$b === b.$b;
	}
	if (a instanceof Vector2) return b instanceof Vector2 && a.x === b.x && a.y === b.y;
	if (a instanceof Color) return b instanceof Color && a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
	return false;
};
const TYPE_ORDER = { undefined: 0, boolean: 1, number: 2, string: 3, object: 4, function: 5 };
$.cmp = function cmp(a, b) {
	if (a === b) return 0;
	const ta = a == null ? "undefined" : typeof a, tb = b == null ? "undefined" : typeof b;
	if (ta !== tb) return TYPE_ORDER[ta] < TYPE_ORDER[tb] ? -1 : 1;
	if (ta === "number" || ta === "string" || ta === "boolean") return a < b ? -1 : (a > b ? 1 : 0);
	if (Array.isArray(a) && Array.isArray(b)) {
		const n = Math.min(a.length, b.length);
		for (let i = 0; i < n; i++) { const c = cmp(a[i], b[i]); if (c) return c; }
		return a.length - b.length;
	}
	return 0;
};
$.in = function (x, c) {
	if (Array.isArray(c)) return c.$has(x);
	if (c instanceof GDDictionary) return c.$has(x);
	if (typeof c === "string") return typeof x === "string" && c.includes(x);
	if (c == null) return false;
	if (typeof c === "object" || typeof c === "function") return typeof x === "string" && (x in c || ("$" + x) in c);
	return false;
};
$.idx = function (a, i) {
	if (Array.isArray(a)) {
		if (i < 0) i += a.length;
		const v = a[i];
		if (v === undefined) {
			if (!(i >= 0 && i < a.length)) emit("script", "Out of bounds get index '" + i + "' (on base: 'Array', size " + a.length + ")");
			return null;
		}
		return v;
	}
	if (a instanceof GDDictionary) return a.$get(i);
	if (typeof a === "string") { if (i < 0) i += a.length; return a.charAt(i); }
	if (a == null) throw new Error("gd: cannot index a null value with " + $.str(i));
	const v = a[i];
	return v === undefined ? null : v;
};
$.sidx = function (a, i, v) {
	if (Array.isArray(a)) {
		if (i < 0) i += a.length;
		if (!(i >= 0 && i < a.length)) { emit("script", "Out of bounds set index '" + i + "' (on base: 'Array', size " + a.length + ")"); return; }
		a[i] = v;
		return;
	}
	if (a instanceof GDDictionary) { a.$set(i, v); return; }
	if (a == null) throw new Error("gd: cannot set index " + $.str(i) + " on a null value");
	a[i] = v;
};
$.uidx = function (a, i, fn) { $.sidx(a, i, fn($.idx(a, i))); };
$.add = function (a, b) {
	if (Array.isArray(a)) return Array.isArray(b) ? a.concat(b) : a.concat([b]);
	if (a instanceof Vector2 && b instanceof Vector2) return new Vector2(a.x + b.x, a.y + b.y);
	return a + b;
};
$.idiv = function (a, b) {
	if (b === 0) { emit("script", "Division by zero"); return 0; }
	return Math.trunc(a / b);
};
$.div = function (a, b) {
	if (Number.isInteger(a) && Number.isInteger(b)) {
		if (b === 0) { emit("script", "Division by zero"); return 0; }
		return Math.trunc(a / b);
	}
	return a / b;
};
$.mod = function (a, b) {
	if (typeof a === "string") return $.fmt(a, b);
	return a % b;
};
$.toInt = function (v) {
	if (typeof v === "number") return Number.isInteger(v) ? v : Math.trunc(v);
	if (v === true) return 1;
	if (v === false) return 0;
	return v;
};
$.iter = function (x) {
	if (Array.isArray(x)) return x;
	if (x instanceof GDDictionary) return x.$keys();
	if (typeof x === "number") { const r = []; for (let i = 0; i < x; i++) r.push(i); return r; }
	if (typeof x === "string") return Array.from(x);
	if (x == null) { emit("script", "Unable to iterate on a null value"); return []; }
	if (typeof x[Symbol.iterator] === "function") return x;
	return [];
};
$.range = function (a, b, s) {
	const r = [];
	if (b === undefined) { for (let i = 0; i < a; i++) r.push(i); return r; }
	if (s === undefined) s = 1;
	if (s === 0) return r;
	if (s > 0) for (let i = a; i < b; i += s) r.push(i);
	else for (let i = a; i > b; i += s) r.push(i);
	return r;
};

// ------------------------------------------------------------------ string conversion / formatting
function numStr(n) {
	if (Number.isInteger(n)) return String(n);
	if (Number.isNaN(n)) return "nan";
	if (n === Infinity) return "inf";
	if (n === -Infinity) return "-inf";
	let s = String(n);
	if (s.includes("e")) return s;
	const fixed = n.toPrecision(15).replace(/\.?0+$/, "");
	if (!fixed.includes("e") && fixed.length < s.length) s = fixed;
	return s;
}
function strIn(x, depth) {
	// representation of a value nested inside an Array / Dictionary
	if (typeof x === "string") return JSON.stringify(x);
	return str1(x, depth);
}
function str1(x, depth) {
	if (x == null) return "<null>";
	switch (typeof x) {
		case "string": return x;
		case "number": return numStr(x);
		case "boolean": return x ? "true" : "false";
		case "function": return isClass(x) ? "<GDScript#" + (x.$gdname || x.name) + ">" : "Callable(" + (x.$n || "lambda") + ")";
	}
	depth = depth || 0;
	if (depth > 12) return "...";
	if (Array.isArray(x)) return "[" + x.map((e) => strIn(e, depth + 1)).join(", ") + "]";
	if (x instanceof GDDictionary) {
		if (x.$m.size === 0) return "{  }";
		const parts = [];
		for (const [k, v] of x.$m) parts.push(strIn(undkey(k), depth + 1) + ": " + strIn(v, depth + 1));
		return "{ " + parts.join(", ") + " }";
	}
	if (x instanceof GDObject) {
		if (typeof x._to_string === "function") return x._to_string();
		return "<" + x.$get_class() + "#" + x.$get_instance_id() + ">";
	}
	if (x instanceof Vector2) return "(" + numStr(x.x) + ", " + numStr(x.y) + ")";
	if (x instanceof Signal) return "Signal(" + x.n + ")";
	return String(x);
}
$.str = function (...a) {
	if (a.length === 1) return str1(a[0], 0);
	let s = "";
	for (let i = 0; i < a.length; i++) s += str1(a[i], 0);
	return s;
};
$.fmt = function (f, args) {
	if (!Array.isArray(args)) args = [args];
	let ai = 0;
	let out = "";
	const n = f.length;
	for (let i = 0; i < n; i++) {
		const c = f[i];
		if (c !== "%") { out += c; continue; }
		i++;
		if (i >= n) { out += "%"; break; }
		if (f[i] === "%") { out += "%"; continue; }
		let plus = false, left = false, zero = false, width = 0, prec = -1;
		for (; i < n; i++) {
			const ch = f[i];
			if (ch === "+") plus = true;
			else if (ch === "-") left = true;
			else if (ch === "0") zero = true;
			else break;
		}
		if (f[i] === "*") { width = $.int(args[ai++]); i++; }
		else { while (i < n && f[i] >= "0" && f[i] <= "9") { width = width * 10 + (f.charCodeAt(i) - 48); i++; } }
		if (f[i] === ".") {
			i++; prec = 0;
			if (f[i] === "*") { prec = $.int(args[ai++]); i++; }
			else { while (i < n && f[i] >= "0" && f[i] <= "9") { prec = prec * 10 + (f.charCodeAt(i) - 48); i++; } }
		}
		const conv = f[i];
		const arg = args[ai++];
		let s;
		switch (conv) {
			case "s": s = str1(arg, 0); break;
			case "d": case "i": { const v = Math.trunc(Number(arg)); s = String(Math.abs(v)); if (v < 0) s = "-" + s; else if (plus) s = "+" + s; break; }
			case "f": { const v = Number(arg); s = Math.abs(v).toFixed(prec < 0 ? 6 : prec); if (v < 0) s = "-" + s; else if (plus) s = "+" + s; break; }
			case "x": s = (Math.trunc(Number(arg)) >>> 0).toString(16); break;
			case "X": s = (Math.trunc(Number(arg)) >>> 0).toString(16).toUpperCase(); break;
			case "o": s = (Math.trunc(Number(arg)) >>> 0).toString(8); break;
			case "c": s = typeof arg === "number" ? String.fromCodePoint(arg) : String(arg); break;
			case "v": s = str1(arg, 0); break;
			default: s = "%" + (conv || ""); ai--; break;
		}
		if (s.length < width) {
			if (left) s = s + " ".repeat(width - s.length);
			else if (zero && conv !== "s") {
				const neg = s[0] === "-" || s[0] === "+";
				s = (neg ? s[0] : "") + "0".repeat(width - s.length) + (neg ? s.slice(1) : s);
			} else s = " ".repeat(width - s.length) + s;
		}
		out += s;
	}
	return out;
};

// ------------------------------------------------------------------ global functions
$.int = function (x) {
	if (typeof x === "number") return Number.isFinite(x) ? Math.trunc(x) : 0;
	if (typeof x === "string") return x.$to_int();
	if (x === true) return 1;
	return 0;
};
$.float = function (x) {
	if (typeof x === "number") return x;
	if (typeof x === "string") return x.$to_float();
	if (x === true) return 1;
	return 0;
};
$.bool = function (x) { return $.t(x); };
$.len = function (x) {
	if (x == null) return 0;
	if (typeof x === "string" || Array.isArray(x)) return x.length;
	if (x instanceof GDDictionary) return x.$m.size;
	return 0;
};
$.abs = Math.abs; $.absf = Math.abs; $.absi = Math.abs;
$.ceil = Math.ceil; $.ceilf = Math.ceil; $.ceili = Math.ceil;
$.floor = Math.floor; $.floorf = Math.floor; $.floori = Math.floor;
$.round = function (x) { return x < 0 ? -Math.round(-x) : Math.round(x); };
$.roundf = $.round; $.roundi = $.round;
$.sign = function (x) { return x > 0 ? 1 : (x < 0 ? -1 : 0); };
$.signf = $.sign; $.signi = $.sign;
$.min = function (...a) { let m = a[0]; for (let i = 1; i < a.length; i++) if (a[i] < m) m = a[i]; return m; };
$.max = function (...a) { let m = a[0]; for (let i = 1; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
$.mini = (a, b) => (a < b ? a : b); $.minf = $.mini;
$.maxi = (a, b) => (a > b ? a : b); $.maxf = $.maxi;
$.clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
$.clampi = $.clamp; $.clampf = $.clamp;
$.pow = Math.pow; $.sqrt = Math.sqrt; $.sin = Math.sin; $.cos = Math.cos; $.tan = Math.tan;
$.asin = Math.asin; $.acos = Math.acos; $.atan = Math.atan; $.atan2 = Math.atan2;
$.exp = Math.exp; $.log = Math.log;
$.lerp = (a, b, t) => a + (b - a) * t; $.lerpf = $.lerp;
$.inverse_lerp = (a, b, v) => (v - a) / (b - a);
$.remap = (v, a, b, c, d) => c + (d - c) * ((v - a) / (b - a));
$.snapped = function (v, step) { return step !== 0 ? Math.floor(v / step + 0.5) * step : v; };
$.snappedf = $.snapped; $.snappedi = $.snapped;
$.fmod = (a, b) => a % b;
$.fposmod = function (a, b) { let v = a % b; if ((v < 0 && b > 0) || (v > 0 && b < 0)) v += b; return v; };
$.posmod = $.fposmod;
$.wrapi = function (v, lo, hi) { const r = hi - lo; return r === 0 ? lo : lo + ((((v - lo) % r) + r) % r); };
$.wrapf = $.wrapi; $.wrap = $.wrapi;
$.is_nan = Number.isNaN; $.is_inf = (x) => x === Infinity || x === -Infinity; $.is_finite = Number.isFinite;
$.is_equal_approx = function (a, b) { if (a === b) return true; let tol = 0.00001 * Math.abs(a); if (tol < 0.00001) tol = 0.00001; return Math.abs(a - b) < tol; };
$.is_zero_approx = (a) => Math.abs(a) < 0.00001;
$.deg_to_rad = (d) => d * Math.PI / 180; $.rad_to_deg = (r) => r * 180 / Math.PI;
$.move_toward = (a, b, d) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
$.smoothstep = function (a, b, x) { const t = $.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
$.step_decimals = function (x) { const s = String(Math.abs(x)); const i = s.indexOf("."); return i < 0 ? 0 : s.length - i - 1; };
$.nearest_po2 = function (v) { let p = 1; while (p < v) p *= 2; return p; };
$.char = (c) => String.fromCodePoint(c);
$.ord = (s) => (s.length ? s.codePointAt(0) : 0);
$.is_same = (a, b) => a === b;
$.is_instance_valid = (x) => x != null && typeof x === "object" && x.$freed !== true;
$.is_instance_of = function (x, T) { return typeof T === "function" ? x instanceof T : false; };
$.typeof = function (x) {
	if (x == null) return 0;
	switch (typeof x) {
		case "boolean": return 1;
		case "number": return Number.isInteger(x) ? 2 : 3;
		case "string": return 4;
		case "function": return isClass(x) ? 24 : 25;
	}
	if (Array.isArray(x)) return 28;
	if (x instanceof GDDictionary) return 27;
	if (x instanceof Vector2) return 5;
	if (x instanceof Color) return 20;
	if (x instanceof Signal) return 26;
	return 24;
};
const TYPE_NAMES = { 0: "Nil", 1: "bool", 2: "int", 3: "float", 4: "String", 5: "Vector2", 20: "Color", 21: "StringName", 22: "NodePath", 24: "Object", 25: "Callable", 26: "Signal", 27: "Dictionary", 28: "Array", 34: "PackedStringArray" };
$.type_string = (t) => TYPE_NAMES[t] || "Variant";
Object.assign($, {
	TYPE_NIL: 0, TYPE_BOOL: 1, TYPE_INT: 2, TYPE_FLOAT: 3, TYPE_STRING: 4, TYPE_VECTOR2: 5, TYPE_VECTOR2I: 6,
	TYPE_RECT2: 7, TYPE_RECT2I: 8, TYPE_VECTOR3: 9, TYPE_VECTOR3I: 10, TYPE_TRANSFORM2D: 11, TYPE_VECTOR4: 12,
	TYPE_VECTOR4I: 13, TYPE_PLANE: 14, TYPE_QUATERNION: 15, TYPE_AABB: 16, TYPE_BASIS: 17, TYPE_TRANSFORM3D: 18,
	TYPE_PROJECTION: 19, TYPE_COLOR: 20, TYPE_STRING_NAME: 21, TYPE_NODE_PATH: 22, TYPE_RID: 23, TYPE_OBJECT: 24,
	TYPE_CALLABLE: 25, TYPE_SIGNAL: 26, TYPE_DICTIONARY: 27, TYPE_ARRAY: 28, TYPE_PACKED_BYTE_ARRAY: 29,
	TYPE_PACKED_INT32_ARRAY: 30, TYPE_PACKED_INT64_ARRAY: 31, TYPE_PACKED_FLOAT32_ARRAY: 32,
	TYPE_PACKED_FLOAT64_ARRAY: 33, TYPE_PACKED_STRING_ARRAY: 34, TYPE_PACKED_VECTOR2_ARRAY: 35,
	TYPE_PACKED_VECTOR3_ARRAY: 36, TYPE_PACKED_COLOR_ARRAY: 37, TYPE_PACKED_VECTOR4_ARRAY: 38, TYPE_MAX: 39,
	OK: 0, FAILED: 1, ERR_UNAVAILABLE: 2, ERR_UNCONFIGURED: 3, ERR_UNAUTHORIZED: 4, ERR_PARAMETER_RANGE_ERROR: 5,
	ERR_OUT_OF_MEMORY: 6, ERR_FILE_NOT_FOUND: 7, ERR_FILE_BAD_DRIVE: 8, ERR_FILE_BAD_PATH: 9,
	ERR_FILE_NO_PERMISSION: 10, ERR_FILE_ALREADY_IN_USE: 11, ERR_FILE_CANT_OPEN: 12, ERR_FILE_CANT_WRITE: 13,
	ERR_FILE_CANT_READ: 14, ERR_FILE_UNRECOGNIZED: 15, ERR_FILE_CORRUPT: 16, ERR_FILE_MISSING_DEPENDENCIES: 17,
	ERR_FILE_EOF: 18, ERR_CANT_OPEN: 19, ERR_CANT_CREATE: 20, ERR_QUERY_FAILED: 21, ERR_ALREADY_IN_USE: 22,
	ERR_LOCKED: 23, ERR_TIMEOUT: 24, ERR_CANT_CONNECT: 25, ERR_CANT_RESOLVE: 26, ERR_CONNECTION_ERROR: 27,
	ERR_CANT_ACQUIRE_RESOURCE: 28, ERR_CANT_FORK: 29, ERR_INVALID_DATA: 30, ERR_INVALID_PARAMETER: 31,
	ERR_ALREADY_EXISTS: 32, ERR_DOES_NOT_EXIST: 33, ERR_DATABASE_CANT_READ: 34, ERR_DATABASE_CANT_WRITE: 35,
	ERR_COMPILATION_FAILED: 36, ERR_METHOD_NOT_FOUND: 37, ERR_LINK_FAILED: 38, ERR_SCRIPT_FAILED: 39,
	ERR_CYCLIC_LINK: 40, ERR_INVALID_DECLARATION: 41, ERR_DUPLICATE_SYMBOL: 42, ERR_PARSE_ERROR: 43,
	ERR_BUSY: 44, ERR_SKIP: 45, ERR_HELP: 46, ERR_BUG: 47, ERR_PRINTER_ON_FIRE: 48,
	CONNECT_DEFERRED: 1, CONNECT_PERSIST: 2, CONNECT_ONE_SHOT: 4, CONNECT_REFERENCE_COUNTED: 8,
	NOTIFICATION_POSTINITIALIZE: 0, NOTIFICATION_PREDELETE: 1, NOTIFICATION_READY: 13, NOTIFICATION_WM_CLOSE_REQUEST: 1006,
	MOUSE_BUTTON_LEFT: 1, MOUSE_BUTTON_RIGHT: 2, MOUSE_BUTTON_MIDDLE: 3, KEY_ESCAPE: 4194305, KEY_ENTER: 4194309, KEY_SPACE: 32,
	PROPERTY_USAGE_STORAGE: 2, PROPERTY_USAGE_DEFAULT: 6, PROPERTY_USAGE_SCRIPT_VARIABLE: 4096,
	SIDE_LEFT: 0, SIDE_TOP: 1, SIDE_RIGHT: 2, SIDE_BOTTOM: 3, HORIZONTAL: 0, VERTICAL: 1,
});
$.error_string = (e) => "Error " + e;
$.print = function (...a) { emit("print", $.str(...a)); };
$.prints = function (...a) { emit("print", a.map((x) => str1(x, 0)).join(" ")); };
$.printt = function (...a) { emit("print", a.map((x) => str1(x, 0)).join("\t")); };
$.printraw = $.print; $.print_rich = $.print; $.print_debug = $.print; $.print_verbose = function () {};
$.printerr = function (...a) { emit("error", $.str(...a)); };
$.push_error = function (...a) { emit("error", $.str(...a)); };
$.push_warning = function (...a) { emit("warning", $.str(...a)); };
$.print_stack = function () {};
$.get_stack = function () { return []; };
$.assert = function (cond, msg) { if (!$.t(cond)) emit("error", "Assertion failed" + (msg ? ": " + msg : "")); };
$.var_to_str = function (v) { return typeof v === "string" ? JSON.stringify(v) : $.str(v); };
$.str_to_var = function (s) { try { return $.fromJS(JSON.parse(s)); } catch (e) { return null; } };
$.inst_to_dict = function (o) { const d = new GDDictionary(); for (const k of Object.keys(o)) if (k[0] !== "$") d.$m.set(k, o[k]); return d; };
$.convert = function (v, t) { return $.type_convert(v, t); };
$.type_convert = function (v, t) {
	switch (t) {
		case 1: return $.t(v);
		case 2: return $.int(v);
		case 3: return $.float(v);
		case 4: case 21: return $.str(v);
		default: return v;
	}
};

// hashing -------------------------------------------------------------------
$.hash = function hash(x) {
	if (x == null) return 0;
	switch (typeof x) {
		case "string": { let h = 5381; for (let i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) >>> 0; return h; }
		case "number": return Number.isInteger(x) ? (x >>> 0) : (Math.floor(x * 1000003) >>> 0);
		case "boolean": return x ? 1 : 0;
		case "function": return 7;
	}
	if (Array.isArray(x)) { let h = 0x811c9dc5; for (let i = 0; i < x.length; i++) h = (Math.imul(h ^ hash(x[i]), 16777619)) >>> 0; return h; }
	if (x instanceof GDDictionary) return x.$hash();
	return $.instance_id(x) >>> 0;
};
let nextId = 1000;
const idMap = new WeakMap();
$.instance_id = function (o) {
	let id = idMap.get(o);
	if (id === undefined) { id = ++nextId; idMap.set(o, id); }
	return id;
};
// the id an object already has, or 0: for callers that must not hand out ids themselves (the interface)
$.peek_instance_id = function (o) { return (o !== null && typeof o === "object" && idMap.get(o)) || 0; };
$.instance_from_id = function () { return null; };

// random ----------------------------------------------------------------------
// Godot's RandomPCG (pcg32) reproduced exactly so that seeded shuffles / coin flips match the original engine.
const M64 = (1n << 64n) - 1n;
const PCG_MULT = 6364136223846793005n;
const PCG_DEFAULT_INC = 1442695040888963407n;
function clz32(x) { return Math.clz32(x); }
class Rng {
	constructor(seed) {
		this.st = 0n; this.inc = ((PCG_DEFAULT_INC << 1n) | 1n) & M64; this.cur = 0n; this.$stNum = 0;
		if (seed === undefined) this.randomize(); else this.setSeed(seed);
	}
	_step() {
		const old = this.st;
		this.st = (old * PCG_MULT + (this.inc | 1n)) & M64;
		const xs = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
		const rot = Number(old >> 59n);
		return ((xs >>> rot) | (xs << ((-rot) & 31))) >>> 0;
	}
	setSeed(s) {
		let seed;
		try { seed = BigInt.asUintN(64, typeof s === "bigint" ? s : BigInt(Math.trunc(Number(s) || 0))); } catch (e) { seed = 0n; }
		this.cur = seed;
		this.st = 0n;
		this.inc = ((PCG_DEFAULT_INC << 1n) | 1n) & M64;
		this._step();
		this.st = (this.st + seed) & M64;
		this._step();
	}
	rand() { return this._step(); }
	randBounded(bound) {
		bound = bound >>> 0;
		if (bound === 0) return 0;
		const threshold = ((4294967296 - bound) % bound) >>> 0;
		for (;;) { const r = this._step(); if (r >= threshold) return r % bound; }
	}
	randi() { return this._step(); }
	randf32() {
		const proto = this._step();
		if (proto === 0) return 0;
		const v = (this._step() | 0x80000001) >>> 0;
		return Math.fround(v * Math.pow(2, -32 - clz32(proto)));
	}
	randd() {
		const proto = this._step();
		if (proto === 0) return 0;
		const hi = BigInt(this._step()), lo = BigInt(this._step());
		const sig = ((hi << 32n) | lo | 0x8000000000000001n) & M64;
		return Number(sig) * Math.pow(2, -64 - clz32(proto));
	}
	randf() { return this.randf32(); }
	randi_range(a, b) {
		a = Math.trunc(a); b = Math.trunc(b);
		if (a === b) return a;
		const min = Math.min(a, b), max = Math.max(a, b);
		const diff = (max - min) >>> 0;
		if (diff === 4294967295) return this._step() + min;
		return this.randBounded(diff + 1) + min;
	}
	randf_range(a, b) { return Math.fround(Math.fround(this.randf32() * Math.fround(b - a)) + a); }
	randfn(mean = 0, dev = 1) {
		const temp = Math.max(this.randf32(), 1.1920929e-7);
		return Math.fround(mean + dev * (Math.cos(Math.PI * 2 * this.randf32()) * Math.sqrt(-2.0 * Math.log(temp))));
	}
	randomize() {
		// $.config.entropy (optional) lets the host make "random" seeds reproducible for a replayable match
		if (typeof $.config.entropy === "function") { this.setSeed($.config.entropy()); return; }
		const t = BigInt(Math.floor(Date.now() / 1000)) + BigInt(Math.floor(nowMsRaw() * 1000)) + BigInt(Math.floor(Math.random() * 4294967296));
		this.setSeed((t * (this.st | 1n) + PCG_DEFAULT_INC) & M64);
	}
	get seed() { return bigToNum(this.cur); }
	set seed(v) { this.setSeed(v); }
	get state() { this.$stNum = bigToNum(this.st); this.$stExact = this.st; return this.$stNum; }
	set state(v) {
		if (typeof v === "bigint") this.st = BigInt.asUintN(64, v);
		else if (v === this.$stNum && this.$stExact !== undefined) this.st = this.$stExact;
		else { try { this.st = BigInt.asUintN(64, BigInt(Math.trunc(Number(v) || 0))); } catch (e) { this.st = 0n; } }
	}
	get_seed() { return this.seed; } set_seed(v) { this.setSeed(v); }
	get_state() { return this.state; } set_state(v) { this.state = v; }
}
function bigToNum(b) { return Number(BigInt.asIntN(64, b)); }
function nowMsRaw() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
$.globalRng = new Rng();
$.randi = () => $.globalRng.randi();
$.randf = () => $.globalRng.randd();
$.randi_range = (a, b) => $.globalRng.randi_range(a, b);
$.randf_range = (a, b) => $.globalRng.randd() * (b - a) + a;
$.randfn = (m, d) => $.globalRng.randfn(m, d);
$.randomize = () => $.globalRng.randomize();
$.seed = (s) => $.globalRng.setSeed(s);
$.rand_from_seed = function (s) { const r = new Rng(s); return [r.randi(), r.state]; };
$.RandomNumberGenerator = Rng;

// ------------------------------------------------------------------ callables
const NULL_CALLABLE = function () { emit("script", "Attempt to call an invalid Callable"); return null; };
NULL_CALLABLE.$null = true;
const cbCache = new WeakMap();
$.cb = function (obj, name) {
	if (obj == null) return NULL_CALLABLE;
	let m = cbCache.get(obj);
	if (!m) { m = new Map(); cbCache.set(obj, m); }
	let f = m.get(name);
	if (!f) {
		f = function (...a) {
			const fn = obj[name];
			if (typeof fn !== "function") { emit("script", "Callable target method not found: " + name); return null; }
			return fn.apply(obj, a);
		};
		f.$o = obj; f.$n = name;
		m.set(name, f);
	}
	return f;
};
function methodName(obj, name) {
	const m = "$" + name;
	if (typeof obj[m] === "function") return m;
	return name;
}
$.Callable = function (obj, name) {
	if (obj == null || name == null) return NULL_CALLABLE;
	return $.cb(obj, methodName(obj, name));
};
function defHidden(proto, name, value) {
	Object.defineProperty(proto, name, { value, writable: true, configurable: true, enumerable: false });
}
const FP = Function.prototype;
defHidden(FP, "$call", function (...a) { return this(...a); });
defHidden(FP, "$callv", function (a) { return this(...(a || [])); });
defHidden(FP, "$call_deferred", function (...a) { $.deferred.push([this, a]); });
defHidden(FP, "$bind", function (...extra) {
	const self = this;
	const f = function (...a) { return self(...a, ...extra); };
	f.$o = self.$o; f.$n = self.$n; f.$b = (self.$b || "") + "|" + extra.map((x) => (x !== null && typeof x === "object") ? "#" + $.instance_id(x) : String(x)).join(",");
	return f;
});
defHidden(FP, "$bindv", function (extra) { return this.$bind(...(extra || [])); });
defHidden(FP, "$unbind", function (n) { const self = this; const f = function (...a) { return self(...a.slice(0, Math.max(0, a.length - n))); }; f.$o = self.$o; f.$n = self.$n; return f; });
defHidden(FP, "$is_valid", function () { return this !== NULL_CALLABLE; });
defHidden(FP, "$is_null", function () { return this === NULL_CALLABLE; });
defHidden(FP, "$is_custom", function () { return this.$o === undefined; });
defHidden(FP, "$is_standard", function () { return this.$o !== undefined; });
defHidden(FP, "$get_object", function () { return this.$o === undefined ? null : this.$o; });
defHidden(FP, "$get_object_id", function () { return this.$o == null ? 0 : $.instance_id(this.$o); });
defHidden(FP, "$get_method", function () { const n = this.$n || ""; return n[0] === "$" ? n.slice(1) : n; });
defHidden(FP, "$get_bound_arguments_count", function () { return 0; });
defHidden(FP, "$get_argument_count", function () { return this.length; });
defHidden(FP, "$hash", function () { return $.hash(this.$n || "lambda"); });
$.deferred = [];
$.flushDeferred = function (limit = 10000) {
	let n = 0;
	while ($.deferred.length && n++ < limit) {
		const [f, a] = $.deferred.shift();
		f(...a);
	}
	return n;
};

// ------------------------------------------------------------------ signals
class Signal {
	constructor(owner, name) { this.o = owner; this.n = name; this.c = []; }
	connect(cb, flags = 0) {
		if (typeof cb !== "function") { emit("error", "Signal.connect: invalid callable for " + this.n); return $.ERR_INVALID_PARAMETER; }
		if (this.is_connected(cb)) return $.ERR_INVALID_PARAMETER;
		this.c.push({ cb, flags });
		return $.OK;
	}
	disconnect(cb) { const i = this.c.findIndex((e) => e.cb === cb || $.eq(e.cb, cb)); if (i >= 0) this.c.splice(i, 1); }
	is_connected(cb) { return this.c.some((e) => e.cb === cb || $.eq(e.cb, cb)); }
	emit(...a) {
		if (this.c.length === 0) return;
		const list = this.c.slice();
		for (const e of list) {
			if (e.flags & 4) { const i = this.c.indexOf(e); if (i >= 0) this.c.splice(i, 1); }
			if (e.flags & 1) $.deferred.push([e.cb, a]);
			else e.cb(...a);
		}
	}
	get_connections() { return this.c.map((e) => $.dict([["signal", this], ["callable", e.cb], ["flags", e.flags]])); }
	has_connections() { return this.c.length > 0; }
	get_name() { return this.n; }
	get_object() { return this.o; }
	get_object_id() { return this.o ? $.instance_id(this.o) : 0; }
	is_null() { return false; }
	then(resolve) { const self = this; const f = function (...a) { self.disconnect(f); resolve(a.length <= 1 ? a[0] : a); }; this.c.push({ cb: f, flags: 0 }); }
}
$.Signal = Signal;

function alias$(K) {
	// make every method reachable under its "$name" alias as well
	for (const proto of [K.prototype, K]) {
		for (const n of Object.getOwnPropertyNames(proto)) {
			if (n === "constructor" || n === "prototype" || n === "length" || n === "name" || n[0] === "$") continue;
			const d = Object.getOwnPropertyDescriptor(proto, n);
			if (d && typeof d.value === "function" && !hasOwn.call(proto, "$" + n)) defHidden(proto, "$" + n, d.value);
		}
	}
}
alias$(Signal);
alias$(Rng);

// ------------------------------------------------------------------ objects
class GDObject {
	constructor(...args) {
		this.$init();
		this._init(...args);
	}
	$init() {}
	_init() {}
	static $new(...a) { return new this(...a); }
	// --- the class object doubles as Godot's Script resource
	static $call(name, ...a) {
		if (name === "new") return new this(...a);
		const f = this[methodName(this, name)];
		if (typeof f !== "function") { emit("script", "Invalid call. Nonexistent static function '" + name + "' in script " + (this.$path || this.name)); return null; }
		return f.apply(this, a);
	}
	static $callv(name, a) { return this.$call(name, ...(a || [])); }
	static $has_method(name) {
		if (name === "new") return true;
		const p = this.prototype;
		return typeof this["$" + name] === "function" || typeof this[name] === "function" || typeof p["$" + name] === "function" || (typeof p[name] === "function" && name !== "constructor");
	}
	static $get(name) { const v = this[name]; return v === undefined ? null : v; }
	static $set(name, v) { this[name] = v; }
	static $get_script_method_list() {
		const out = [];
		for (const holder of [this.prototype, this]) {
			for (const n of Object.getOwnPropertyNames(holder)) {
				if (n === "constructor" || n === "prototype" || n === "length" || n === "name" || n === "$init") continue;
				const d = Object.getOwnPropertyDescriptor(holder, n);
				if (d && typeof d.value === "function") out.push($.dict([["name", n[0] === "$" ? n.slice(1) : n], ["args", []], ["default_args", []], ["flags", holder === this ? 33 : 1]]));
			}
		}
		return out;
	}
	static $get_script_property_list() { return []; }
	static $get_script_signal_list() { return []; }
	static $get_script_constant_map() { const d = $.dict(); for (const n of (this.$consts || [])) d.$set(n, this[n]); return d; }
	static $get_base_script() { const b = Object.getPrototypeOf(this); return (b && b.$path) ? b : null; }
	static $get_global_name() { return this.$gdname || ""; }
	static $get_instance_base_type() { let K = this; while (K && !hasOwn.call(K, "$native")) K = Object.getPrototypeOf(K); return (K && K.$native) || "RefCounted"; }
	static $can_instantiate() { return true; }
	static $is_tool() { return false; }
	static $get_path() { return this.$path || ""; }
	static $get_class() { return "GDScript"; }
	static $is_class(n) { return n === "GDScript" || n === "Script" || n === "Resource" || n === "RefCounted" || n === "Object"; }
	static $get_instance_id() { return $.instance_id(this); }
	static $has_source_code() { return true; }
	static $reload() { return $.OK; }
	static $get_meta(k, d = null) { return (this.$smeta && this.$smeta.has(k)) ? this.$smeta.get(k) : d; }
	static $set_meta(k, v) { if (!hasOwn.call(this, "$smeta")) this.$smeta = new Map(); this.$smeta.set(k, v); }
	static $has_meta(k) { return !!(hasOwn.call(this, "$smeta") && this.$smeta.has(k)); }
	$get(name) {
		const v = this[name];
		return v === undefined ? null : v;
	}
	$set(name, v) { this[name] = v; }
	$get_indexed(path) { let o = this; for (const p of String(path).split(":")) { if (o == null) return null; o = o[p]; } return o === undefined ? null : o; }
	$call(name, ...a) {
		const f = this[methodName(this, name)];
		if (typeof f !== "function") { emit("script", "Invalid call. Nonexistent function '" + name + "' in base '" + this.$get_class() + "'"); return null; }
		return f.apply(this, a);
	}
	$callv(name, a) { return this.$call(name, ...(a || [])); }
	$call_deferred(name, ...a) { $.deferred.push([$.cb(this, methodName(this, name)), a]); }
	$set_deferred(name, v) { this[name] = v; }
	$has_method(name) {
		const proto = Object.getPrototypeOf(this);
		return typeof proto["$" + name] === "function" || (typeof proto[name] === "function" && name !== "constructor");
	}
	$has_signal(name) { return this[name] instanceof Signal; }
	$connect(sig, cb, flags = 0) { const s = this[sig]; return s instanceof Signal ? s.connect(cb, flags) : $.ERR_INVALID_PARAMETER; }
	$disconnect(sig, cb) { const s = this[sig]; if (s instanceof Signal) s.disconnect(cb); }
	$is_connected(sig, cb) { const s = this[sig]; return s instanceof Signal ? s.is_connected(cb) : false; }
	$emit_signal(sig, ...a) { const s = this[sig]; if (s instanceof Signal) s.emit(...a); return $.OK; }
	$get_signal_connection_list(sig) { const s = this[sig]; return s instanceof Signal ? s.get_connections() : []; }
	$get_script() { return this.constructor; }
	$set_script() {}
	$get_class() { return this.constructor.$native || "RefCounted"; }
	$is_class(n) { let K = this.constructor; while (K && K !== Object) { if (K.$native === n || K.$gdname === n || K.name === n) return true; K = Object.getPrototypeOf(K); } return false; }
	$get_instance_id() { return $.instance_id(this); }
	$set_meta(k, v) { if (!this.$meta) this.$meta = new Map(); if (v == null) this.$meta.delete(k); else this.$meta.set(k, v); }
	$get_meta(k, d = null) { if (this.$meta && this.$meta.has(k)) return this.$meta.get(k); return d; }
	$has_meta(k) { return !!(this.$meta && this.$meta.has(k)); }
	$remove_meta(k) { if (this.$meta) this.$meta.delete(k); }
	$get_meta_list() { return this.$meta ? Array.from(this.$meta.keys()) : []; }
	$free() { this.$freed = true; }
	$queue_free() { this.$freed = true; }
	$is_queued_for_deletion() { return this.$freed === true; }
	$notification() {}
	$notify_property_list_changed() {}
	$to_string() { return $.str(this); }
	$get_property_list() {
		const out = [];
		for (const k of Object.keys(this)) {
			if (k[0] === "$") continue;
			out.push($.dict([["name", k], ["type", $.typeof(this[k])], ["usage", 4096 | 6]]));
		}
		return out;
	}
	$get_method_list() {
		const out = []; const seen = new Set();
		let p = Object.getPrototypeOf(this);
		while (p && p !== Object.prototype) {
			for (const n of Object.getOwnPropertyNames(p)) {
				if (n === "constructor" || seen.has(n)) continue;
				const d = Object.getOwnPropertyDescriptor(p, n);
				if (d && typeof d.value === "function") { seen.add(n); out.push($.dict([["name", n[0] === "$" ? n.slice(1) : n]])); }
			}
			p = Object.getPrototypeOf(p);
		}
		return out;
	}
	$get_reference_count() { return 1; }
	$reference() { return true; }
	$unreference() { return false; }
	$init_ref() { return true; }
	$duplicate() {
		const o = Object.create(Object.getPrototypeOf(this));
		for (const k of Object.keys(this)) { const v = this[k]; o[k] = (v instanceof Signal) ? new Signal(o, v.n) : v; }
		return o;
	}
	$emit_changed() {}
	$tr(s) { return s; }
	toString() { return $.str(this); }
}
GDObject.$native = "Object";
$.GDObject = GDObject;
class RefCounted extends GDObject {}
RefCounted.$native = "RefCounted";
class Resource extends RefCounted {
	$init() { super.$init(); this.resource_path = ""; this.resource_name = ""; }
	$take_over_path(p) { this.resource_path = p; }
	$get_path() { return this.resource_path; }
}
Resource.$native = "Resource";
class Node extends GDObject {
	$init() { super.$init(); this.name = ""; this.$children = []; this.$parent = null; this.$intree = false; }
	$add_child(c) { if (!c) return; c.$parent = this; this.$children.push(c); if (this.$intree) enterTree(c); }
	$remove_child(c) { const i = this.$children.indexOf(c); if (i >= 0) this.$children.splice(i, 1); if (c) { c.$parent = null; c.$intree = false; } }
	$get_children() { return this.$children.slice(); }
	$get_child_count() { return this.$children.length; }
	$get_child(i) { if (i < 0) i += this.$children.length; return this.$children[i] || null; }
	$get_parent() { return this.$parent; }
	$get_node_or_null(path) {
		let p = String(path);
		let cur = this;
		if (p.startsWith("/root/")) { cur = $.tree.root; p = p.slice(6); } else if (p === "/root") return $.tree.root;
		for (const part of p.split("/")) {
			if (!part || part === ".") continue;
			if (part === "..") { cur = cur.$parent; if (!cur) return null; continue; }
			cur = cur.$children.find((c) => c.name === part);
			if (!cur) return null;
		}
		return cur;
	}
	$get_node(path) { return this.$get_node_or_null(path); }
	$has_node(path) { return this.$get_node_or_null(path) != null; }
	$find_child(name) { for (const c of this.$children) { if (c.name === name) return c; const r = c.$find_child(name); if (r) return r; } return null; }
	$get_tree() { return this.$intree ? $.tree : null; }
	$is_inside_tree() { return this.$intree; }
	$is_node_ready() { return this.$intree; }
	$get_name() { return this.name; }
	$set_name(n) { this.name = n; }
	$get_path() { return this.$parent ? this.$parent.$get_path() + "/" + this.name : "/" + this.name; }
	$queue_free() { this.$freed = true; if (this.$parent) this.$parent.$remove_child(this); }
	$free() { this.$queue_free(); }
	$set_process() {} $set_physics_process() {} $set_process_input() {}
	$add_to_group() {} $remove_from_group() {} $is_in_group() { return false; }
	$get_index() { return this.$parent ? this.$parent.$children.indexOf(this) : 0; }
	$get_window() { return null; } $get_viewport() { return null; }
	$get_class() { return this.constructor.$native || "Node"; }
	$propagate_call() {} $request_ready() {} $print_tree() {}
	$is_ancestor_of(n) { let p = n ? n.$parent : null; while (p) { if (p === this) return true; p = p.$parent; } return false; }
	$move_child() {} $reparent(p) { if (this.$parent) this.$parent.$remove_child(this); p.$add_child(this); }
	$get_owner() { return null; } $set_owner() {}
	$create_tween() { return null; }
}
Node.$native = "Node";
function enterTree(n) {
	n.$intree = true;
	for (const c of n.$children) enterTree(c);
	if (typeof n._enter_tree === "function") n._enter_tree();
	if (!n.$readied) { n.$readied = true; if (typeof n._ready === "function") n._ready(); }
}
class Control extends Node {
	$init() { super.$init(); this.visible = true; this.size = new Vector2(0, 0); this.position = new Vector2(0, 0); }
	$hide() { this.visible = false; } $show() { this.visible = true; }
	$is_visible_in_tree() { return this.visible; }
	$get_rect() { return null; } $get_global_rect() { return null; } $get_viewport_rect() { return null; }
	$queue_redraw() {} $grab_focus() {} $release_focus() {} $has_focus() { return false; }
	$accept_event() {} $set_anchors_preset() {} $get_minimum_size() { return new Vector2(0, 0); }
	$reset_size() {} $set_size() {} $set_position() {}
}
Control.$native = "Control";
class SceneTree extends GDObject {
	$init() { super.$init(); this.root = new Node(); this.root.name = "root"; this.root.$intree = true; this.process_frame = new Signal(this, "process_frame"); this.physics_frame = new Signal(this, "physics_frame"); this.paused = false; this.current_scene = null; }
	$quit() {} $create_timer() { return { timeout: new Signal(null, "timeout") }; }
	$get_root() { return this.root; }
	$get_frame() { return 0; }
	$change_scene_to_file() { return $.OK; }
	$get_nodes_in_group() { return []; }
	$get_class() { return "SceneTree"; }
}
SceneTree.$native = "SceneTree";
const natives = { Object: GDObject, RefCounted, Resource, Node, Control, SceneTree, MainLoop: SceneTree };
for (const k of ["Object", "RefCounted", "Resource", "Node", "Control"]) $.C[k] = natives[k];
$.Node = Node; $.Control = Control; $.RefCounted = RefCounted; $.Resource = Resource; $.Object = GDObject; $.SceneTree = SceneTree; $.MainLoop = SceneTree;
$.native = function (name) {
	if (natives[name]) return natives[name];
	const base = (name === "Thread" || name === "Mutex" || name === "Logger") ? RefCounted : (/Container|Button|Label|Rect|Panel|Edit|Range|Canvas|Window|Sprite|Control/.test(name) ? Control : Node);
	const K = { [name]: class extends base {} }[name];
	K.$native = name;
	natives[name] = K;
	return K;
};
// methods reachable on the base classes without the "$" prefix too (used by hand-written code)
$.tree = null;
$.resetTree = function () { $.tree = new SceneTree(); singletons.clear(); return $.tree; };

// autoload singletons ---------------------------------------------------------
const autoloadPaths = new Map();
const singletons = new Map();
$.S = {};
$.autoloads = function (map) {
	for (const name of Object.keys(map)) {
		autoloadPaths.set(name, map[name]);
		if (!hasOwn.call($.S, name)) Object.defineProperty($.S, name, { configurable: true, enumerable: true, get() { return $.autoload(name); } });
	}
};
$.setAutoload = function (name, inst) {
	singletons.set(name, inst);
	if (!hasOwn.call($.S, name)) Object.defineProperty($.S, name, { configurable: true, enumerable: true, get() { return $.autoload(name); } });
	if (inst && inst instanceof Node) { inst.name = name; if (!$.tree) $.resetTree(), singletons.set(name, inst); if (!inst.$parent) $.tree.root.$add_child(inst); }
};
$.bootAutoloads = function () {
	// what Godot does at start-up: one instance of every autoload, in project order, added under /root
	$.resetTree();
	for (const name of autoloadPaths.keys()) $.autoload(name);
	return $.tree;
};
$.autoload = function (name) {
	if (singletons.has(name)) return singletons.get(name);
	const path = autoloadPaths.get(name);
	if (!path || !entries.has(path)) return null;
	if (!$.tree) $.resetTree();
	const K = $.P[path];
	const inst = new K();
	singletons.set(name, inst);
	if (inst instanceof Node) { inst.name = name; $.tree.root.$add_child(inst); }
	return inst;
};

// ------------------------------------------------------------------ small value types
class Vector2 {
	constructor(x = 0, y = 0) { this.x = x; this.y = y; }
	length() { return Math.hypot(this.x, this.y); }
	distance_to(o) { return Math.hypot(this.x - o.x, this.y - o.y); }
	normalized() { const l = this.length(); return l ? new Vector2(this.x / l, this.y / l) : new Vector2(); }
}
alias$(Vector2);
$.Vector2 = function (x = 0, y = 0) { return new Vector2(x, y); };
$.Vector2.ZERO = new Vector2(0, 0); $.Vector2.ONE = new Vector2(1, 1);
$.Vector2i = $.Vector2;
class Color {
	constructor(r = 0, g = 0, b = 0, a = 1) {
		if (typeof r === "string") { const h = r.replace("#", ""); this.r = parseInt(h.slice(0, 2), 16) / 255; this.g = parseInt(h.slice(2, 4), 16) / 255; this.b = parseInt(h.slice(4, 6), 16) / 255; this.a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : (typeof g === "number" ? g : 1); }
		else if (r instanceof Color) { this.r = r.r; this.g = r.g; this.b = r.b; this.a = typeof g === "number" ? g : r.a; }
		else { this.r = r; this.g = g; this.b = b; this.a = a; }
	}
	to_html(alpha = true) { const h = (v) => Math.round($.clamp(v, 0, 1) * 255).toString(16).padStart(2, "0"); return h(this.r) + h(this.g) + h(this.b) + (alpha ? h(this.a) : ""); }
	lightened(t) { return new Color(this.r + (1 - this.r) * t, this.g + (1 - this.g) * t, this.b + (1 - this.b) * t, this.a); }
	darkened(t) { return new Color(this.r * (1 - t), this.g * (1 - t), this.b * (1 - t), this.a); }
}
alias$(Color);
$.Color = function (r, g, b, a) { return new Color(r, g, b, a); };
$.Color.WHITE = new Color(1, 1, 1, 1); $.Color.BLACK = new Color(0, 0, 0, 1); $.Color.TRANSPARENT = new Color(0, 0, 0, 0);
$.Color.html = (s) => new Color(s);
$.Color8 = (r, g, b, a = 255) => new Color(r / 255, g / 255, b / 255, a / 255);
$.Rect2 = function (x = 0, y = 0, w = 0, h = 0) { return { position: new Vector2(x, y), size: new Vector2(w, h) }; };
$.String = function (x) { return x === undefined ? "" : $.str(x); };
$.String.chr = (c) => String.fromCodePoint(c);
$.String.num = (v, decimals = -1) => (decimals >= 0 ? Number(v).toFixed(decimals) : numStr(v));
$.String.num_int64 = (v, base = 10, cap = false) => { const t = Math.trunc(v).toString(base); return cap ? t.toUpperCase() : t; };
$.String.num_uint64 = $.String.num_int64;
$.String.num_scientific = (v) => Number(v).toExponential();
$.String.humanize_size = (n) => { const u = ["B", "KiB", "MiB", "GiB", "TiB"]; let i = 0; let v = n; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return (i === 0 ? String(v) : v.toFixed(2)) + " " + u[i]; };
aliasObj($.String);
$.StringName = $.String; $.NodePath = $.String;
$.Array = function (x) { return Array.isArray(x) ? x.slice() : []; };
for (const n of ["PackedStringArray", "PackedInt32Array", "PackedInt64Array", "PackedFloat32Array", "PackedFloat64Array", "PackedByteArray", "PackedVector2Array", "PackedColorArray"]) $[n] = $.Array;

class GDWeakRef {
	constructor(o) { this.r = (o != null && typeof WeakRef !== "undefined") ? new WeakRef(o) : null; this.o = this.r ? null : o; }
	get_ref() { if (this.r) { const v = this.r.deref(); return v === undefined ? null : v; } return this.o == null ? null : this.o; }
}
alias$(GDWeakRef);
$.WeakRef = GDWeakRef;
$.weakref = function (o) { return o == null ? null : new GDWeakRef(o); };
class Mutex { lock() {} unlock() {} try_lock() { return true; } }
alias$(Mutex);
$.Mutex = Mutex; $.Semaphore = Mutex;

// ------------------------------------------------------------------ Array methods
function installAll(proto, methods) {
	for (const k of Object.keys(methods)) defHidden(proto, "$" + k, methods[k]);
}
function normIdx(a, i) { return i < 0 ? i + a.length : i; }
const ArrayM = {
	append(v) { this.push(v); },
	push_back(v) { this.push(v); },
	push_front(v) { this.unshift(v); },
	append_array(o) { if (o) for (let i = 0; i < o.length; i++) this.push(o[i]); },
	pop_back() { return this.length ? this.pop() : null; },
	pop_front() { return this.length ? this.shift() : null; },
	pop_at(i) { i = normIdx(this, i); if (i < 0 || i >= this.length) return null; return this.splice(i, 1)[0]; },
	insert(i, v) { i = normIdx(this, i); this.splice(i, 0, v); return 0; },
	remove_at(i) { i = normIdx(this, i); if (i >= 0 && i < this.length) this.splice(i, 1); },
	erase(v) { const i = this.$find(v); if (i >= 0) this.splice(i, 1); },
	has(v) { return this.$find(v) >= 0; },
	find(v, from = 0) {
		const n = this.length;
		if (from < 0) from += n;
		if (v === null || typeof v !== "object") {
			if (v === null) { for (let i = from; i < n; i++) if (this[i] == null) return i; return -1; }
			for (let i = from; i < n; i++) if (this[i] === v) return i;
			return -1;
		}
		for (let i = from; i < n; i++) if (this[i] === v || $.eq(this[i], v)) return i;
		return -1;
	},
	rfind(v, from = -1) { const n = this.length; if (from < 0) from += n; for (let i = Math.min(from, n - 1); i >= 0; i--) if ($.eq(this[i], v)) return i; return -1; },
	find_custom(cb, from = 0) { for (let i = from; i < this.length; i++) if ($.t(cb(this[i]))) return i; return -1; },
	rfind_custom(cb, from = -1) { const n = this.length; if (from < 0) from += n; for (let i = Math.min(from, n - 1); i >= 0; i--) if ($.t(cb(this[i]))) return i; return -1; },
	count(v) { let c = 0; for (let i = 0; i < this.length; i++) if ($.eq(this[i], v)) c++; return c; },
	size() { return this.length; },
	is_empty() { return this.length === 0; },
	clear() { this.length = 0; },
	duplicate(deep = false) { return deep ? this.map(deepCopy) : this.slice(); },
	slice(begin = 0, end = 0x7fffffff, step = 1, deep = false) {
		const n = this.length;
		if (step === 0) return [];
		if (begin < 0) begin = Math.max(0, begin + n);
		if (end < 0) end = Math.max(step > 0 ? 0 : -1, end + n);
		begin = Math.min(begin, n); end = Math.min(end, n);
		const r = [];
		if (step > 0) for (let i = begin; i < end; i += step) r.push(deep ? deepCopy(this[i]) : this[i]);
		else for (let i = Math.min(begin, n - 1); i > end; i += step) r.push(deep ? deepCopy(this[i]) : this[i]);
		return r;
	},
	sort() { this.sort($.cmp); },
	sort_custom(cb) { this.sort((a, b) => ($.t(cb(a, b)) ? -1 : ($.t(cb(b, a)) ? 1 : 0))); },
	bsearch(v, before = true) { let lo = 0, hi = this.length; while (lo < hi) { const mid = (lo + hi) >> 1; const c = $.cmp(this[mid], v); if (c < 0 || (!before && c === 0)) lo = mid + 1; else hi = mid; } return lo; },
	bsearch_custom(v, cb, before = true) { let lo = 0, hi = this.length; while (lo < hi) { const mid = (lo + hi) >> 1; if ($.t(cb(this[mid], v)) || (!before && !$.t(cb(v, this[mid])))) lo = mid + 1; else hi = mid; } return lo; },
	shuffle() { for (let i = this.length - 1; i >= 1; i--) { const j = $.globalRng.rand() % (i + 1); const t = this[j]; this[j] = this[i]; this[i] = t; } },
	reverse() { this.reverse(); },
	filter(cb) { const r = []; for (let i = 0; i < this.length; i++) if ($.t(cb(this[i]))) r.push(this[i]); return r; },
	map(cb) { const r = new Array(this.length); for (let i = 0; i < this.length; i++) r[i] = cb(this[i]); return r; },
	reduce(cb, acc = null) { let i = 0; if (acc === null && this.length) { acc = this[0]; i = 1; } for (; i < this.length; i++) acc = cb(acc, this[i]); return acc; },
	any(cb) { for (let i = 0; i < this.length; i++) if ($.t(cb(this[i]))) return true; return false; },
	all(cb) { for (let i = 0; i < this.length; i++) if (!$.t(cb(this[i]))) return false; return true; },
	front() { return this.length ? this[0] : null; },
	back() { return this.length ? this[this.length - 1] : null; },
	max() { if (!this.length) return null; let m = this[0]; for (let i = 1; i < this.length; i++) if ($.cmp(this[i], m) > 0) m = this[i]; return m; },
	min() { if (!this.length) return null; let m = this[0]; for (let i = 1; i < this.length; i++) if ($.cmp(this[i], m) < 0) m = this[i]; return m; },
	pick_random() { return this.length ? this[$.globalRng.rand() % this.length] : null; },
	resize(n) { const old = this.length; this.length = n; for (let i = old; i < n; i++) this[i] = null; return 0; },
	fill(v) { for (let i = 0; i < this.length; i++) this[i] = v; },
	assign(o) { this.length = 0; for (let i = 0; i < o.length; i++) this.push(o[i]); },
	get(i) { return $.idx(this, i); },
	set(i, v) { $.sidx(this, i, v); },
	hash() { return $.hash(this); },
	join(sep = "") { return this.map((x) => str1(x, 0)).join(sep); },
	is_read_only() { return Object.isFrozen(this); },
	make_read_only() {},
	is_typed() { return false; },
	is_same_typed() { return true; },
	get_typed_builtin() { return 0; },
	to_byte_array() { return this.slice(); },
	get_string_from_utf8() { try { return new TextDecoder().decode(Uint8Array.from(this)); } catch (e) { return ""; } },
	get_string_from_ascii() { return String.fromCharCode(...this); },
	hex_encode() { return this.map((b) => (b & 255).toString(16).padStart(2, "0")).join(""); },
};
installAll(Array.prototype, ArrayM);

// ------------------------------------------------------------------ String methods
function isSpace(c) { return c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v"; }
const StringM = {
	length() { return this.length; },
	is_empty() { return this.length === 0; },
	begins_with(s) { return this.startsWith(s); },
	ends_with(s) { return this.endsWith(s); },
	contains(s) { return this.includes(s); },
	containsn(s) { return this.toLowerCase().includes(String(s).toLowerCase()); },
	find(s, from = 0) { return this.indexOf(s, from); },
	findn(s, from = 0) { return this.toLowerCase().indexOf(String(s).toLowerCase(), from); },
	rfind(s, from = -1) { return from < 0 ? this.lastIndexOf(s) : this.lastIndexOf(s, from); },
	rfindn(s, from = -1) { const a = this.toLowerCase(), b = String(s).toLowerCase(); return from < 0 ? a.lastIndexOf(b) : a.lastIndexOf(b, from); },
	substr(from, len = -1) { return len < 0 ? this.substring(from) : this.substring(from, from + len); },
	left(n) { return n < 0 ? this.substring(0, Math.max(0, this.length + n)) : this.substring(0, n); },
	right(n) { return n < 0 ? this.substring(Math.min(this.length, -n)) : this.substring(Math.max(0, this.length - n)); },
	split(d = "", allow_empty = true, maxsplit = 0) {
		let parts;
		const s = String(this);
		if (d === "") parts = Array.from(s);
		else if (maxsplit > 0) {
			parts = []; let rest = s;
			while (parts.length < maxsplit) { const i = rest.indexOf(d); if (i < 0) break; parts.push(rest.substring(0, i)); rest = rest.substring(i + d.length); }
			parts.push(rest);
		} else parts = s.split(d);
		return allow_empty ? parts : parts.filter((p) => p !== "");
	},
	rsplit(d = "", allow_empty = true, maxsplit = 0) {
		const s = String(this);
		if (maxsplit <= 0 || d === "") return s.$split(d, allow_empty, 0);
		const parts = []; let rest = s;
		while (parts.length < maxsplit) { const i = rest.lastIndexOf(d); if (i < 0) break; parts.unshift(rest.substring(i + d.length)); rest = rest.substring(0, i); }
		parts.unshift(rest);
		return allow_empty ? parts : parts.filter((p) => p !== "");
	},
	split_floats(d, allow_empty = true) { return this.$split(d, allow_empty).map((x) => x.$to_float()); },
	strip_edges(l = true, r = true) { let a = 0, b = this.length; if (l) while (a < b && (isSpace(this[a]) || this.charCodeAt(a) < 33)) a++; if (r) while (b > a && (isSpace(this[b - 1]) || this.charCodeAt(b - 1) < 33)) b--; return this.substring(a, b); },
	strip_escapes() { let o = ""; for (const c of this) if (c.charCodeAt(0) >= 32) o += c; return o; },
	lstrip(chars) { let a = 0; while (a < this.length && chars.includes(this[a])) a++; return this.substring(a); },
	rstrip(chars) { let b = this.length; while (b > 0 && chars.includes(this[b - 1])) b--; return this.substring(0, b); },
	to_lower() { return this.toLowerCase(); },
	to_upper() { return this.toUpperCase(); },
	to_int() {
		const s = String(this);
		let neg = false, out = 0, seen = false;
		for (let i = 0; i < s.length; i++) {
			const c = s.charCodeAt(i);
			if (c >= 48 && c <= 57) { out = out * 10 + (c - 48); seen = true; }
			else if (c === 45 && !seen) neg = !neg;
			else if (c === 46) break;
		}
		return neg ? -out : out;
	},
	to_float() { const m = /^\s*[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)/.exec(this); return m ? parseFloat(m[0]) : 0; },
	is_valid_int() { return /^[-+]?\d+$/.test(this); },
	is_valid_float() { return /^[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)$/.test(this); },
	is_valid_identifier() { return /^[A-Za-z_][A-Za-z0-9_]*$/.test(this); },
	is_valid_hex_number(p = false) { return (p ? /^[-+]?0x[0-9a-fA-F]+$/ : /^[-+]?[0-9a-fA-F]+$/).test(this); },
	is_valid_filename() { return this.length > 0 && !/[:\/\\?*"|%<>]/.test(this); },
	hex_to_int() { const v = parseInt(this, 16); return Number.isNaN(v) ? 0 : v; },
	bin_to_int() { const v = parseInt(this.replace(/^0b/, ""), 2); return Number.isNaN(v) ? 0 : v; },
	replace(a, b) { return a === "" ? String(this) : this.split(a).join(b); },
	replacen(a, b) { if (a === "") return String(this); return this.replace(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), () => b); },
	format(values, placeholder = "{_}") {
		let s = String(this);
		const wrap = (k) => placeholder.replace("_", String(k));
		if (values instanceof GDDictionary) { for (const [k, v] of values.$m) s = s.split(wrap(k)).join(str1(v, 0)); }
		else if (Array.isArray(values)) {
			values.forEach((v, i) => {
				if (Array.isArray(v) && v.length === 2) s = s.split(wrap(v[0])).join(str1(v[1], 0));
				else if (s.includes(wrap(i))) s = s.split(wrap(i)).join(str1(v, 0));
				else { const j = s.indexOf(placeholder); if (j >= 0) s = s.substring(0, j) + str1(v, 0) + s.substring(j + placeholder.length); }
			});
		}
		return s;
	},
	join(parts) { return (parts || []).map((x) => str1(x, 0)).join(this); },
	pad_zeros(n) { const s = String(this); const neg = s[0] === "-"; const digits = neg ? s.slice(1) : s; const dot = digits.indexOf("."); const intLen = dot < 0 ? digits.length : dot; return (neg ? "-" : "") + "0".repeat(Math.max(0, n - intLen)) + digits; },
	pad_decimals(n) { const s = String(this); const dot = s.indexOf("."); if (dot < 0) return n > 0 ? s + "." + "0".repeat(n) : s; const dec = s.length - dot - 1; if (dec >= n) return n === 0 ? s.substring(0, dot) : s.substring(0, dot + 1 + n); return s + "0".repeat(n - dec); },
	lpad(n, c = " ") { return this.padStart(n, c); },
	rpad(n, c = " ") { return this.padEnd(n, c); },
	repeat(n) { return n > 0 ? this.repeat(n) : ""; },
	capitalize() { return this.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()); },
	to_snake_case() { return this.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[\s\-]+/g, "_").toLowerCase(); },
	to_pascal_case() { return this.replace(/(^|[_\s\-]+)([a-zA-Z0-9])/g, (m, a, b) => b.toUpperCase()); },
	to_camel_case() { const p = this.$to_pascal_case(); return p.charAt(0).toLowerCase() + p.slice(1); },
	trim_prefix(p) { return this.startsWith(p) ? this.substring(p.length) : String(this); },
	trim_suffix(p) { return p !== "" && this.endsWith(p) ? this.substring(0, this.length - p.length) : String(this); },
	casecmp_to(o) { return this < o ? -1 : (this > o ? 1 : 0); },
	nocasecmp_to(o) { const a = this.toLowerCase(), b = String(o).toLowerCase(); return a < b ? -1 : (a > b ? 1 : 0); },
	naturalnocasecmp_to(o) { return Math.sign(this.localeCompare(o, undefined, { numeric: true, sensitivity: "base" })); },
	naturalcasecmp_to(o) { return Math.sign(this.localeCompare(o, undefined, { numeric: true })); },
	filecasecmp_to(o) { return this.$naturalcasecmp_to(o); },
	filenocasecmp_to(o) { return this.$naturalnocasecmp_to(o); },
	hash() { return $.hash(String(this)); },
	md5_text() { return md5(utf8(String(this))); },
	sha256_text() { return sha256hex(utf8(String(this))); },
	sha1_text() { return sha1hex(utf8(String(this))); },
	md5_buffer() { return hexToBytes(md5(utf8(String(this)))); },
	sha256_buffer() { return hexToBytes(sha256hex(utf8(String(this)))); },
	to_utf8_buffer() { return Array.from(utf8(String(this))); },
	to_ascii_buffer() { return Array.from(this, (c) => c.charCodeAt(0) & 255); },
	get_file() { const s = this.replace(/\\/g, "/"); const i = s.lastIndexOf("/"); return i < 0 ? s : s.substring(i + 1); },
	get_base_dir() { const s = String(this); const i = s.lastIndexOf("/"); if (i < 0) return ""; const p = s.indexOf("://"); if (p >= 0 && i <= p + 2) return s.substring(0, p + 3); return s.substring(0, i); },
	get_basename() { const s = String(this); const i = s.lastIndexOf("."); const j = s.lastIndexOf("/"); return (i < 0 || i < j) ? s : s.substring(0, i); },
	get_extension() { const s = String(this); const i = s.lastIndexOf("."); const j = s.lastIndexOf("/"); return (i < 0 || i < j) ? "" : s.substring(i + 1); },
	path_join(p) { const s = String(this); if (s === "") return p; if (s.endsWith("/") || p.startsWith("/")) return s + p; return s + "/" + p; },
	simplify_path() { return String(this).replace(/\\/g, "/").replace(/([^:\/])\/+/g, "$1/"); },
	is_absolute_path() { return this.startsWith("/") || /^[a-zA-Z]+:\/\//.test(this) || /^[a-zA-Z]:[\\/]/.test(this); },
	is_relative_path() { return !this.$is_absolute_path(); },
	count(s, from = 0, to = 0) { if (s === "") return 0; const str = to > 0 ? this.substring(from, to) : this.substring(from); let c = 0, i = 0; while ((i = str.indexOf(s, i)) >= 0) { c++; i += s.length; } return c; },
	countn(s, from = 0, to = 0) { return this.toLowerCase().$count(String(s).toLowerCase(), from, to); },
	insert(pos, s) { return this.substring(0, pos) + s + this.substring(pos); },
	erase(pos, n = 1) { return this.substring(0, pos) + this.substring(pos + n); },
	reverse() { return Array.from(this).reverse().join(""); },
	unicode_at(i) { return this.codePointAt(i) || 0; },
	chr(c) { return String.fromCodePoint(c); },
	uri_encode() { return encodeURIComponent(this); },
	uri_decode() { try { return decodeURIComponent(this); } catch (e) { return String(this); } },
	c_escape() { return this.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r").replace(/"/g, "\\\"").replace(/'/g, "\\'"); },
	c_unescape() { return this.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\r/g, "\r").replace(/\\"/g, "\"").replace(/\\'/g, "'").replace(/\\\\/g, "\\"); },
	json_escape() { return JSON.stringify(String(this)).slice(1, -1); },
	xml_escape() { return this.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;"); },
	xml_unescape() { return this.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&"); },
	get_slice(d, i) { const p = this.split(d); return i >= 0 && i < p.length ? p[i] : ""; },
	get_slice_count(d) { return this.split(d).length; },
	dedent() { const lines = this.split("\n"); let m = Infinity; for (const l of lines) { if (!l.trim()) continue; const k = l.length - l.trimStart().length; if (k < m) m = k; } if (!Number.isFinite(m)) m = 0; return lines.map((l) => l.substring(Math.min(m, l.length - l.trimStart().length))).join("\n"); },
	indent(p) { return this.split("\n").map((l) => (l ? p + l : l)).join("\n"); },
	similarity(o) { const a = String(this), b = String(o); if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0; const bg = (s) => { const r = []; for (let i = 0; i < s.length - 1; i++) r.push(s.substr(i, 2)); return r; }; const x = bg(a), y = bg(b); let hit = 0; for (const g of x) { const j = y.indexOf(g); if (j >= 0) { hit++; y.splice(j, 1); } } return (2 * hit) / (x.length + bg(b).length); },
	match(expr) { const re = new RegExp("^" + String(expr).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$"); return re.test(this); },
	matchn(expr) { return this.toLowerCase().$match(String(expr).toLowerCase()); },
	is_subsequence_of(t) { let i = 0; for (const c of t) { if (c === this[i]) i++; if (i >= this.length) return true; } return this.length === 0; },
	validate_filename() { return this.replace(/[:\/\\?*"|%<>]/g, "_"); },
	validate_node_name() { return this.replace(/[.:@\/"%]/g, "_"); },
	num(v) { return numStr(v); },
	get(i) { return this.charAt(i); },
	bigrams() { const r = []; for (let i = 0; i < this.length - 1; i++) r.push(this.substr(i, 2)); return r; },
};
installAll(String.prototype, StringM);
// numbers stringified through "$" helpers occasionally (e.g. `str(x).pad_zeros`) – nothing to install on Number.

// ------------------------------------------------------------------ digests
function utf8(s) {
	if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s);
	const out = [];
	for (let i = 0; i < s.length; i++) {
		let c = s.codePointAt(i);
		if (c > 0xffff) i++;
		if (c < 0x80) out.push(c);
		else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
		else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
		else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
	}
	return Uint8Array.from(out);
}
function decodeUtf8(bytes) {
	if (bytes == null) return "";
	if (typeof TextDecoder !== "undefined") { let t = new TextDecoder("utf-8").decode(bytes); if (t.charCodeAt(0) === 0xfeff) t = t.slice(1); return t; }
	let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}
function hexToBytes(h) { const r = []; for (let i = 0; i < h.length; i += 2) r.push(parseInt(h.substr(i, 2), 16)); return r; }
function md5(bytes) {
	const K = new Int32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
	for (let i = 0; i < 64; i++) K[i] = (Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
	const n = bytes.length, total = ((n + 8) >> 6) + 1;
	const w = new Int32Array(total * 16);
	for (let i = 0; i < n; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8);
	w[n >> 2] |= 0x80 << ((n % 4) * 8);
	w[total * 16 - 2] = (n * 8) | 0;
	w[total * 16 - 1] = Math.floor(n / 536870912);
	let a = 0x67452301, b = 0xefcdab89 | 0, c = 0x98badcfe | 0, d = 0x10325476;
	for (let o = 0; o < w.length; o += 16) {
		let A = a, B = b, C = c, D = d;
		for (let i = 0; i < 64; i++) {
			let f, g;
			if (i < 16) { f = (B & C) | (~B & D); g = i; }
			else if (i < 32) { f = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
			else if (i < 48) { f = B ^ C ^ D; g = (3 * i + 5) % 16; }
			else { f = C ^ (B | ~D); g = (7 * i) % 16; }
			const s = S[((i >> 4) << 2) + (i % 4)];
			const x = (A + f + K[i] + w[o + g]) | 0;
			A = D; D = C; C = B;
			B = (B + ((x << s) | (x >>> (32 - s)))) | 0;
		}
		a = (a + A) | 0; b = (b + B) | 0; c = (c + C) | 0; d = (d + D) | 0;
	}
	const hex = (v) => { let s = ""; for (let i = 0; i < 4; i++) s += ((v >>> (i * 8)) & 255).toString(16).padStart(2, "0"); return s; };
	return hex(a) + hex(b) + hex(c) + hex(d);
}
function sha256hex(bytes) {
	const K = [];
	let np = 0;
	for (let c = 2; np < 64; c++) { let p = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { p = false; break; } if (p) { K[np++] = (Math.pow(c, 1 / 3) * 4294967296) | 0; } }
	let h = [0x6a09e667, 0xbb67ae85 | 0, 0x3c6ef372, 0xa54ff53a | 0, 0x510e527f, 0x9b05688c | 0, 0x1f83d9ab, 0x5be0cd19];
	const n = bytes.length, total = ((n + 8) >> 6) + 1;
	const w = new Int32Array(total * 16);
	for (let i = 0; i < n; i++) w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
	w[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
	w[total * 16 - 1] = (n * 8) | 0;
	w[total * 16 - 2] = Math.floor(n / 536870912);
	const m = new Int32Array(64);
	const rr = (x, k) => (x >>> k) | (x << (32 - k));
	for (let o = 0; o < w.length; o += 16) {
		for (let i = 0; i < 16; i++) m[i] = w[o + i];
		for (let i = 16; i < 64; i++) {
			const s0 = rr(m[i - 15], 7) ^ rr(m[i - 15], 18) ^ (m[i - 15] >>> 3);
			const s1 = rr(m[i - 2], 17) ^ rr(m[i - 2], 19) ^ (m[i - 2] >>> 10);
			m[i] = (m[i - 16] + s0 + m[i - 7] + s1) | 0;
		}
		let [a, b, c, d, e, f, g, hh] = h;
		for (let i = 0; i < 64; i++) {
			const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
			const ch = (e & f) ^ (~e & g);
			const t1 = (hh + S1 + ch + K[i] + m[i]) | 0;
			const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
			const mj = (a & b) ^ (a & c) ^ (b & c);
			const t2 = (S0 + mj) | 0;
			hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
		}
		h = [(h[0] + a) | 0, (h[1] + b) | 0, (h[2] + c) | 0, (h[3] + d) | 0, (h[4] + e) | 0, (h[5] + f) | 0, (h[6] + g) | 0, (h[7] + hh) | 0];
	}
	return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}
function sha1hex(bytes) {
	let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
	const n = bytes.length, total = ((n + 8) >> 6) + 1;
	const w = new Int32Array(total * 16);
	for (let i = 0; i < n; i++) w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
	w[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
	w[total * 16 - 1] = (n * 8) | 0;
	const m = new Int32Array(80);
	const rl = (x, k) => (x << k) | (x >>> (32 - k));
	for (let o = 0; o < w.length; o += 16) {
		for (let i = 0; i < 16; i++) m[i] = w[o + i];
		for (let i = 16; i < 80; i++) m[i] = rl(m[i - 3] ^ m[i - 8] ^ m[i - 14] ^ m[i - 16], 1);
		let a = h0, b = h1, c = h2, d = h3, e = h4;
		for (let i = 0; i < 80; i++) {
			let f, k;
			if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
			else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
			else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc | 0; }
			else { f = b ^ c ^ d; k = 0xca62c1d6 | 0; }
			const t = (rl(a, 5) + f + e + k + m[i]) | 0;
			e = d; d = c; c = rl(b, 30); b = a; a = t;
		}
		h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
	}
	return [h0, h1, h2, h3, h4].map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}
$.md5 = (s) => md5(utf8(s));
$.sha256 = (s) => sha256hex(utf8(s));

// ------------------------------------------------------------------ JSON
function jsonOut(v, indent, sortKeys, cur, depth) {
	if (v == null) return "null";
	switch (typeof v) {
		case "boolean": return v ? "true" : "false";
		case "number": return Number.isFinite(v) ? numStr(v) : "null";
		case "string": return JSON.stringify(v);
		case "function": return JSON.stringify(str1(v, 0));
	}
	if (depth > 512) return "null";
	const nl = indent ? "\n" : "", next = cur + indent, colon = indent ? ": " : ":";
	if (Array.isArray(v)) {
		if (!v.length) return "[]";
		return "[" + nl + v.map((x) => next + jsonOut(x, indent, sortKeys, next, depth + 1)).join("," + nl) + nl + cur + "]";
	}
	if (v instanceof GDDictionary) {
		if (!v.$m.size) return "{}";
		let keys = Array.from(v.$m.keys());
		if (sortKeys) keys = keys.slice().sort((a, b) => { const x = str1(undkey(a), 0), y = str1(undkey(b), 0); return x < y ? -1 : (x > y ? 1 : 0); });
		return "{" + nl + keys.map((k) => next + JSON.stringify(str1(undkey(k), 0)) + colon + jsonOut(v.$m.get(k), indent, sortKeys, next, depth + 1)).join("," + nl) + nl + cur + "}";
	}
	return JSON.stringify(str1(v, 0));
}
class GDJSON extends RefCounted {
	$init() { super.$init(); this.data = null; this.$err = ""; this.$line = 0; }
	parse(text) {
		try { this.data = $.fromJS(JSON.parse(text)); this.$err = ""; return $.OK; }
		catch (e) { this.data = null; this.$err = String(e && e.message || e); return $.ERR_PARSE_ERROR; }
	}
	get_data() { return this.data; }
	get_error_message() { return this.$err; }
	get_error_line() { return this.$line; }
	get_parsed_text() { return ""; }
	static stringify(v, indent = "", sort_keys = true) { return jsonOut(v, indent || "", sort_keys, "", 0); }
	static parse_string(text) {
		if (typeof text !== "string") return null;
		try { return $.fromJS(JSON.parse(text)); } catch (e) { return null; }
	}
}
alias$(GDJSON);
$.JSON = GDJSON;

// ------------------------------------------------------------------ virtual file system
class VFS {
	// files: path -> string | Uint8Array.  provider (optional): { has(p), read(p), list(dir) -> {files, dirs}, dirExists(dir) }
	constructor() { this.files = new Map(); this.dirs = new Set(); this.removed = new Set(); this.onWrite = null; this.onRemove = null; this.provider = null; }
	norm(p) { p = String(p).replace(/\\/g, "/"); const m = /^([a-z]+:\/\/)(.*)$/.exec(p); let head = "", rest = p; if (m) { head = m[1]; rest = m[2]; } rest = rest.replace(/\/+/g, "/"); if (rest.length > 1 && rest.endsWith("/")) rest = rest.slice(0, -1); return head + rest; }
	has(p) { p = this.norm(p); if (this.files.has(p)) return true; return !!(this.provider && !this.removed.has(p) && this.provider.has(p)); }
	read(p) {
		p = this.norm(p);
		let v = this.files.get(p);
		if (v === undefined && this.provider && !this.removed.has(p)) v = this.provider.read(p);
		return v === undefined || v === null ? null : v;
	}
	write(p, data) { p = this.norm(p); this.files.set(p, data); this.removed.delete(p); this.mkdirs(p.substring(0, p.lastIndexOf("/"))); if (this.onWrite) this.onWrite(p, data); }
	remove(p) {
		p = this.norm(p);
		let had = this.files.delete(p);
		if (this.provider && this.provider.has(p)) { this.removed.add(p); had = true; }
		if (!had) this.dirs.delete(p);
		if (this.onRemove) this.onRemove(p);
		return had;
	}
	mkdirs(d) { d = this.norm(d); while (d && !/^[a-z]+:\/\/?$/.test(d) && !this.dirs.has(d)) { this.dirs.add(d); const i = d.lastIndexOf("/"); if (i < 0) break; d = d.substring(0, i); } }
	dirExists(d) {
		d = this.norm(d);
		if (/^[a-z]+:\/\/$/.test(d) || this.dirs.has(d)) return true;
		const pre = d.endsWith("/") ? d : d + "/";
		for (const k of this.files.keys()) if (k.startsWith(pre)) return true;
		return !!(this.provider && this.provider.dirExists(d));
	}
	list(d) {
		d = this.norm(d); const pre = d.endsWith("/") ? d : d + "/";
		const files = new Set(), dirs = new Set();
		if (this.provider) {
			const l = this.provider.list(d);
			if (l) { for (const f of l.files) if (!this.removed.has(pre + f)) files.add(f); for (const x of l.dirs) dirs.add(x); }
		}
		for (const k of this.files.keys()) { if (!k.startsWith(pre)) continue; const rest = k.substring(pre.length); const i = rest.indexOf("/"); if (i < 0) files.add(rest); else dirs.add(rest.substring(0, i)); }
		for (const k of this.dirs) { if (!k.startsWith(pre)) continue; const rest = k.substring(pre.length); if (!rest) continue; const i = rest.indexOf("/"); dirs.add(i < 0 ? rest : rest.substring(0, i)); }
		return { files: Array.from(files).sort(), dirs: Array.from(dirs).sort() };
	}
	clearPrefix(prefix) { for (const k of Array.from(this.files.keys())) if (k.startsWith(prefix)) this.files.delete(k); for (const k of Array.from(this.dirs)) if (k.startsWith(prefix)) this.dirs.delete(k); for (const k of Array.from(this.removed)) if (k.startsWith(prefix)) this.removed.delete(k); }
}
$.vfs = new VFS();
class GDFile extends RefCounted {
	$init() { super.$init(); this.$path = ""; this.$mode = 1; this.$buf = ""; this.$bytes = null; this.$pos = 0; this.$open = false; this.$dirty = false; }
	static open(path, mode) {
		const f = new GDFile();
		f.$path = path; f.$mode = mode;
		if (mode === 1 || mode === 3) {
			const data = $.vfs.read(path);
			if (data === null) { GDFile.$lastErr = $.ERR_FILE_NOT_FOUND; return null; }
			if (typeof data === "string") { f.$buf = data; f.$bytes = null; }
			else { f.$buf = null; f.$bytes = data; }
		} else { f.$buf = ""; f.$dirty = true; }
		f.$open = true;
		GDFile.$lastErr = $.OK;
		return f;
	}
	static get_open_error() { return GDFile.$lastErr || 0; }
	static file_exists(path) { return $.vfs.has(path); }
	static get_file_as_string(path) { const d = $.vfs.read(path); return d == null ? "" : (typeof d === "string" ? d : decodeUtf8(d)); }
	static get_file_as_bytes(path) { const d = $.vfs.read(path); if (d == null) return []; return typeof d === "string" ? Array.from(utf8(d)) : Array.from(d); }
	static get_modified_time() { return 0; }
	static get_size(path) { const d = $.vfs.read(path); if (d == null) return -1; return typeof d === "string" ? utf8(d).length : d.length; }
	static get_access_time() { return 0; }
	static open_compressed() { return null; }
	static open_encrypted_with_pass() { return null; }
	static get_md5(path) { const d = $.vfs.read(path); return d == null ? "" : md5(typeof d === "string" ? utf8(d) : d); }
	static get_sha256(path) { const d = $.vfs.read(path); return d == null ? "" : sha256hex(typeof d === "string" ? utf8(d) : d); }
	$text() { if (this.$buf === null) this.$buf = decodeUtf8(this.$bytes); return this.$buf; }
	$raw() { return this.$bytes ? this.$bytes : utf8(this.$buf || ""); }
	get_as_text() { return this.$text(); }
	get_length() { return this.$raw().length; }
	get_buffer(n) { const b = this.$raw(); const r = Array.from(b.slice(this.$pos, this.$pos + n)); this.$pos += r.length; return r; }
	get_line() { const t = this.$text(); if (this.$pos >= t.length) { this.$pos = t.length + 1; return ""; } let i = t.indexOf("\n", this.$pos); if (i < 0) i = t.length; let line = t.substring(this.$pos, i); this.$pos = i + 1; if (line.endsWith("\r")) line = line.slice(0, -1); return line; }
	eof_reached() { return this.$pos >= this.$text().length; }
	get_position() { return this.$pos; }
	seek(p) { this.$pos = p; }
	seek_end() { this.$pos = this.$text().length; }
	store_string(s) { this.$buf = this.$text() + String(s); this.$bytes = null; this.$dirty = true; return true; }
	store_line(s) { this.$buf = this.$text() + String(s) + "\n"; this.$bytes = null; this.$dirty = true; return true; }
	store_buffer(b) { const add = Uint8Array.from(b || []); if (this.$bytes === null && (this.$buf === null || this.$buf === "")) this.$bytes = add; else { const cur = this.$raw(); const all = new Uint8Array(cur.length + add.length); all.set(cur, 0); all.set(add, cur.length); this.$bytes = all; } this.$buf = null; this.$dirty = true; return true; }
	store_var() { return false; } get_var() { return null; }
	flush() { if (this.$dirty && this.$mode !== 1) { $.vfs.write(this.$path, this.$bytes ? this.$bytes : this.$buf); } }
	close() { this.flush(); this.$open = false; }
	is_open() { return this.$open; }
	get_error() { return $.OK; }
	get_path() { return this.$path; }
	get_path_absolute() { return this.$path; }
}
GDFile.READ = 1; GDFile.WRITE = 2; GDFile.READ_WRITE = 3; GDFile.WRITE_READ = 7;
alias$(GDFile);
// writes are committed when the file object is closed or dropped; engine code usually just lets it go out of scope
const origStore = GDFile.prototype.store_string;
GDFile.prototype.store_string = function (s) { const r = origStore.call(this, s); this.flush(); return r; };
GDFile.prototype.$store_string = GDFile.prototype.store_string;
const origLine = GDFile.prototype.store_line;
GDFile.prototype.store_line = function (s) { const r = origLine.call(this, s); this.flush(); return r; };
GDFile.prototype.$store_line = GDFile.prototype.store_line;
const origBuf = GDFile.prototype.store_buffer;
GDFile.prototype.store_buffer = function (b) { const r = origBuf.call(this, b); this.flush(); return r; };
GDFile.prototype.$store_buffer = GDFile.prototype.store_buffer;
$.FileAccess = GDFile;
class GDDir extends RefCounted {
	$init() { super.$init(); this.$path = ""; this.$iter = []; this.$i = 0; this.$cur = ""; this.$curDir = false; this.include_hidden = false; this.include_navigational = false; }
	static open(path) { if (!$.vfs.dirExists(path)) return null; const d = new GDDir(); d.$path = $.vfs.norm(path); return d; }
	static get_open_error() { return $.OK; }
	static dir_exists_absolute(p) { return $.vfs.dirExists(p); }
	static make_dir_recursive_absolute(p) { $.vfs.mkdirs(p); return $.OK; }
	static make_dir_absolute(p) { $.vfs.mkdirs(p); return $.OK; }
	static remove_absolute(p) { return $.vfs.remove(p) ? $.OK : ($.vfs.dirs.delete($.vfs.norm(p)) ? $.OK : $.FAILED); }
	static rename_absolute(a, b) { const d = $.vfs.read(a); if (d === null) return $.FAILED; $.vfs.write(b, d); $.vfs.remove(a); return $.OK; }
	static copy_absolute(a, b) { const d = $.vfs.read(a); if (d === null) return $.FAILED; $.vfs.write(b, d); return $.OK; }
	static get_files_at(p) { return $.vfs.list(p).files; }
	static get_directories_at(p) { return $.vfs.list(p).dirs; }
	$abs(p) { p = String(p); return /^[a-z]+:\/\//.test(p) ? p : (this.$path.endsWith("/") ? this.$path + p : this.$path + "/" + p); }
	get_files() { return $.vfs.list(this.$path).files; }
	get_directories() { return $.vfs.list(this.$path).dirs; }
	list_dir_begin() { const l = $.vfs.list(this.$path); this.$iter = l.dirs.map((d) => [d, true]).concat(l.files.map((f) => [f, false])); this.$i = 0; return $.OK; }
	get_next() { if (this.$i >= this.$iter.length) { this.$cur = ""; return ""; } const e = this.$iter[this.$i++]; this.$cur = e[0]; this.$curDir = e[1]; return e[0]; }
	current_is_dir() { return this.$curDir; }
	list_dir_end() { this.$iter = []; }
	file_exists(p) { return $.vfs.has(this.$abs(p)); }
	dir_exists(p) { return $.vfs.dirExists(this.$abs(p)); }
	make_dir(p) { $.vfs.mkdirs(this.$abs(p)); return $.OK; }
	make_dir_recursive(p) { $.vfs.mkdirs(this.$abs(p)); return $.OK; }
	remove(p) { return GDDir.remove_absolute(this.$abs(p)); }
	rename(a, b) { return GDDir.rename_absolute(this.$abs(a), this.$abs(b)); }
	copy(a, b) { return GDDir.copy_absolute(this.$abs(a), this.$abs(b)); }
	get_current_dir() { return this.$path; }
	change_dir(p) { this.$path = $.vfs.norm(this.$abs(p)); return $.OK; }
}
alias$(GDDir);
$.DirAccess = GDDir;
$.ResourceLoader = {
	CACHE_MODE_IGNORE: 0, CACHE_MODE_REUSE: 1, CACHE_MODE_REPLACE: 2, CACHE_MODE_IGNORE_DEEP: 3, CACHE_MODE_REPLACE_DEEP: 4,
	exists(p) { return entries.has(p) || $.vfs.has(p); },
	load(p) { return $.load(p); },
	has_cached() { return false; },
};
$.ResourceLoader.$exists = $.ResourceLoader.exists; $.ResourceLoader.$load = $.ResourceLoader.load;
$.ResourceSaver = { save() { return $.OK; }, $save() { return $.OK; } };
$.ProjectSettings = {
	settings: new Map(),
	globalize_path(p) { return p; },
	localize_path(p) { return p; },
	get_setting(k, d = null) { return this.settings.has(k) ? this.settings.get(k) : d; },
	has_setting(k) { return this.settings.has(k); },
	set_setting(k, v) { this.settings.set(k, v); },
	get_setting_with_override(k) { return this.settings.has(k) ? this.settings.get(k) : null; },
};
$.OS = {
	features: new Set(["web", "release", "template"]),
	env: new Map(),
	get_name() { return "Web"; },
	has_feature(f) { return this.features.has(f); },
	is_debug_build() { return false; },
	get_cmdline_args() { return []; },
	get_cmdline_user_args() { return []; },
	get_environment(k) { return this.env.get(k) || ""; },
	has_environment(k) { return this.env.has(k); },
	get_user_data_dir() { return "user://"; },
	get_executable_path() { return ""; },
	get_unique_id() { return "ptcg-web"; },
	get_processor_count() { return 1; },
	get_locale() { return "zh_CN"; },
	get_locale_language() { return "zh"; },
	get_model_name() { return "Web"; },
	get_static_memory_usage() { return 0; },
	get_process_id() { return 1; },
	get_version() { return ""; },
	get_distribution_name() { return ""; },
	delay_msec() {}, delay_usec() {},
	shell_open() { return $.OK; },
	is_stdout_verbose() { return false; },
	is_userfs_persistent() { return true; },
	get_system_dir() { return ""; },
	get_data_dir() { return "user://"; },
	request_permissions() { return true; },
	get_granted_permissions() { return []; },
	get_thread_caller_id() { return 1; },
	get_main_thread_id() { return 1; },
	crash() {}, kill() { return $.OK; }, execute() { return -1; }, create_process() { return -1; },
};
const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
function nowMs() { return ((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - t0; }
function pad2(n) { return String(n).padStart(2, "0"); }
function dateDict(d, utc) {
	const g = (l, u) => (utc ? d[u]() : d[l]());
	return $.dict([["year", g("getFullYear", "getUTCFullYear")], ["month", g("getMonth", "getUTCMonth") + 1], ["day", g("getDate", "getUTCDate")], ["weekday", g("getDay", "getUTCDay")], ["hour", g("getHours", "getUTCHours")], ["minute", g("getMinutes", "getUTCMinutes")], ["second", g("getSeconds", "getUTCSeconds")], ["dst", false]]);
}
function dateStr(d, utc, space) {
	const g = (l, u) => (utc ? d[u]() : d[l]());
	return g("getFullYear", "getUTCFullYear") + "-" + pad2(g("getMonth", "getUTCMonth") + 1) + "-" + pad2(g("getDate", "getUTCDate")) + (space ? " " : "T") + pad2(g("getHours", "getUTCHours")) + ":" + pad2(g("getMinutes", "getUTCMinutes")) + ":" + pad2(g("getSeconds", "getUTCSeconds"));
}
$.Time = {
	get_ticks_msec() { return Math.floor(nowMs()); },
	get_ticks_usec() { return Math.floor(nowMs() * 1000); },
	get_unix_time_from_system() { return Date.now() / 1000; },
	get_datetime_string_from_system(utc = false, space = false) { return dateStr(new Date(), utc, space); },
	get_datetime_dict_from_system(utc = false) { return dateDict(new Date(), utc); },
	get_date_dict_from_system(utc = false) { return dateDict(new Date(), utc); },
	get_time_dict_from_system(utc = false) { return dateDict(new Date(), utc); },
	get_date_string_from_system(utc = false) { return dateStr(new Date(), utc, false).substring(0, 10); },
	get_time_string_from_system(utc = false) { return dateStr(new Date(), utc, false).substring(11); },
	get_datetime_string_from_unix_time(t, space = false) { return dateStr(new Date(t * 1000), true, space); },
	get_date_string_from_unix_time(t) { return dateStr(new Date(t * 1000), true, false).substring(0, 10); },
	get_time_string_from_unix_time(t) { return dateStr(new Date(t * 1000), true, false).substring(11); },
	get_datetime_dict_from_unix_time(t) { return dateDict(new Date(t * 1000), true); },
	get_unix_time_from_datetime_string(s) { const v = Date.parse(String(s).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? "" : "Z")); return Number.isNaN(v) ? 0 : Math.floor(v / 1000); },
	get_unix_time_from_datetime_dict(d) { return Math.floor(Date.UTC(d.$get("year", 1970), d.$get("month", 1) - 1, d.$get("day", 1), d.$get("hour", 0), d.$get("minute", 0), d.$get("second", 0)) / 1000); },
	get_time_zone_from_system() { return $.dict([["bias", -new Date().getTimezoneOffset()], ["name", ""]]); },
};
$.Engine = {
	time_scale: 1,
	get_main_loop() { if (!$.tree) $.resetTree(); return $.tree; },
	is_editor_hint() { return false; },
	has_singleton() { return false; },
	get_singleton() { return null; },
	get_version_info() { return $.dict([["major", 4], ["minor", 6], ["patch", 0], ["string", "4.6-js"]]); },
	get_frames_drawn() { return 0; },
	get_process_frames() { return 0; },
	get_physics_frames() { return 0; },
	get_frames_per_second() { return 60; },
	is_in_physics_frame() { return false; },
	get_architecture_name() { return "wasm32"; },
};
function withMeta(o) {
	const meta = new Map();
	o.get_meta = (k, d = null) => (meta.has(k) ? meta.get(k) : d);
	o.set_meta = (k, v) => { if (v == null) meta.delete(k); else meta.set(k, v); };
	o.has_meta = (k) => meta.has(k);
	o.remove_meta = (k) => { meta.delete(k); };
	o.get_meta_list = () => Array.from(meta.keys());
	o.$clearMeta = () => meta.clear();
}
withMeta($.Engine); withMeta($.OS); withMeta($.ProjectSettings);
aliasObj($.ProjectSettings); aliasObj($.OS); aliasObj($.Time); aliasObj($.Engine);

class GDRegExMatch extends RefCounted {
	$init() { super.$init(); this.$mt = null; this.subject = ""; this.strings = []; this.names = $.dict(); }
	get_string(g = 0) { if (!this.$mt) return ""; if (typeof g === "string") return (this.$mt.groups && this.$mt.groups[g]) || ""; return this.$mt[g] === undefined ? "" : this.$mt[g]; }
	get_start(g = 0) { if (!this.$mt) return -1; if (g === 0) return this.$mt.index; const s = this.get_string(g); return s === "" ? -1 : this.subject.indexOf(s, this.$mt.index); }
	get_end(g = 0) { const s = this.get_start(g); return s < 0 ? -1 : s + this.get_string(g).length; }
	get_group_count() { return this.$mt ? this.$mt.length - 1 : 0; }
	get_strings() { return this.strings; }
}
alias$(GDRegExMatch);
class GDRegEx extends RefCounted {
	$init() { super.$init(); this.$re = null; this.$src = ""; }
	static create_from_string(p) { const r = new GDRegEx(); r.compile(p); return r; }
	compile(p) { this.$src = p; try { let flags = "gu"; let src = String(p); const m = /^\(\?([a-z]+)\)/.exec(src); if (m) { src = src.substring(m[0].length); if (m[1].includes("i")) flags += "i"; if (m[1].includes("s")) flags += "s"; if (m[1].includes("m")) flags += "m"; } src = src.replace(/\(\?P</g, "(?<"); this.$re = new RegExp(src, flags); return $.OK; } catch (e) { try { this.$re = new RegExp(String(p), "g"); return $.OK; } catch (e2) { this.$re = null; return $.FAILED; } } }
	is_valid() { return this.$re !== null; }
	get_pattern() { return this.$src; }
	clear() { this.$re = null; }
	$wrap(mt, subject) { const r = new GDRegExMatch(); r.$mt = mt; r.subject = subject; r.strings = Array.from(mt, (x) => (x === undefined ? "" : x)); if (mt.groups) for (const k of Object.keys(mt.groups)) r.names.$set(k, mt.groups[k]); return r; }
	search(subject, offset = 0) { if (!this.$re) return null; this.$re.lastIndex = offset; const mt = this.$re.exec(subject); return mt ? this.$wrap(mt, subject) : null; }
	search_all(subject, offset = 0) { if (!this.$re) return []; const out = []; this.$re.lastIndex = offset; let mt; while ((mt = this.$re.exec(subject)) !== null) { out.push(this.$wrap(mt, subject)); if (mt[0] === "") this.$re.lastIndex++; } return out; }
	sub(subject, repl, all = false) { if (!this.$re) return subject; const r = String(repl).replace(/\$(\d+)/g, "$$$1").replace(/\\(\d+)/g, "$$$1"); if (all) return subject.replace(this.$re, r); const one = new RegExp(this.$re.source, this.$re.flags.replace("g", "")); return subject.replace(one, r); }
}
alias$(GDRegEx);
$.RegEx = GDRegEx; $.RegExMatch = GDRegExMatch;
$.Marshalls = {
	utf8_to_base64(s) { const b = utf8(s); let bin = ""; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); return typeof btoa !== "undefined" ? btoa(bin) : Buffer.from(b).toString("base64"); },
	base64_to_utf8(s) { try { if (typeof atob !== "undefined") { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); } return Buffer.from(s, "base64").toString("utf8"); } catch (e) { return ""; } },
	raw_to_base64(a) { let bin = ""; for (let i = 0; i < a.length; i++) bin += String.fromCharCode(a[i] & 255); return typeof btoa !== "undefined" ? btoa(bin) : Buffer.from(a).toString("base64"); },
	base64_to_raw(s) { try { if (typeof atob !== "undefined") { const bin = atob(s); return Array.from(bin, (c) => c.charCodeAt(0)); } return Array.from(Buffer.from(s, "base64")); } catch (e) { return []; } },
};
aliasObj($.Marshalls);
$.ClassDB = { class_exists(n) { return !!natives[n]; }, $class_exists(n) { return !!natives[n]; }, can_instantiate() { return false; }, $can_instantiate() { return false; }, instantiate() { return null; }, $instantiate() { return null; } };
$.Performance = { get_monitor() { return 0; }, $get_monitor() { return 0; }, MEMORY_STATIC: 0 };
$.DisplayServer = { get_name() { return "headless"; }, $get_name() { return "headless"; }, screen_get_size() { return new Vector2(390, 844); }, window_get_size() { return new Vector2(390, 844); } };
aliasObj($.DisplayServer);
class HashingContext extends RefCounted {
	$init() { super.$init(); this.$t = 2; this.$chunks = []; }
	start(t) { this.$t = t; this.$chunks = []; return $.OK; }
	update(b) { this.$chunks.push(Uint8Array.from(b || [])); return $.OK; }
	finish() { let n = 0; for (const c of this.$chunks) n += c.length; const all = new Uint8Array(n); let o = 0; for (const c of this.$chunks) { all.set(c, o); o += c.length; } const h = this.$t === 0 ? md5(all) : (this.$t === 1 ? sha1hex(all) : sha256hex(all)); return hexToBytes(h); }
}
HashingContext.HASH_MD5 = 0; HashingContext.HASH_SHA1 = 1; HashingContext.HASH_SHA256 = 2;
alias$(HashingContext);
$.HashingContext = HashingContext;
alias$(GDObject); alias$(Node); alias$(Control); alias$(SceneTree); alias$(Resource);
function unalias$(holder) {
	for (const n of Object.getOwnPropertyNames(holder)) {
		if (n[0] !== "$" || n.length < 2 || n === "$init") continue;
		const plain = n.slice(1);
		if (plain in holder) continue;
		const d = Object.getOwnPropertyDescriptor(holder, n);
		if (d && typeof d.value === "function") defHidden(holder, plain, d.value);
	}
}
for (const K of [GDObject, Resource, Node, Control, SceneTree]) { unalias$(K.prototype); unalias$(K); }
unalias$(Array.prototype); unalias$(String.prototype); unalias$(Function.prototype);

// anything else that the engine names but never really uses resolves to an inert stub
const INERT = ["Input", "RenderingServer", "IP", "Geometry2D", "TranslationServer", "Thread", "HTTPRequest", "HTTPClient", "Image",
	"ImageTexture", "Texture2D", "Timer", "Tween", "Crypto", "ConfigFile", "ZIPReader", "ZIPPacker", "Expression", "Node2D",
	"CanvasItem", "PackedScene", "InputEvent", "InputEventKey", "InputEventMouseButton", "Label", "Button",
	"Window", "Viewport", "AudioStreamPlayer", "AudioServer", "WorkerThreadPool", "StreamPeerBuffer", "FontFile", "Font", "Theme",
	"StyleBoxFlat", "TextureRect", "ColorRect", "Panel", "PanelContainer", "VBoxContainer", "HBoxContainer", "GridContainer",
	"ScrollContainer", "MarginContainer", "CenterContainer", "LineEdit", "TextEdit", "RichTextLabel", "OptionButton", "CheckBox",
	"ProgressBar", "Sprite2D", "AnimationPlayer", "SubViewport", "JavaScriptBridge", "JavaScriptObject", "Shader", "ShaderMaterial",
	"GradientTexture2D", "Gradient", "Curve", "EditorInterface", "ResourceUID", "UndoRedo", "Logger"];
for (const n of INERT) if (!$[n]) $[n] = $.native(n);

$.reset = function () {
	// forget run-time state between independent test runs (class definitions stay)
	$.tree = null; singletons.clear(); $.deferred.length = 0; $.logs.errors.length = 0; $.logs.warnings.length = 0; $.logs.script.length = 0;
};
$.internals = { utf8, md5, sha256hex, sha1hex, str1, natives, entries, NULL_CALLABLE, isClass };
return $;
});
