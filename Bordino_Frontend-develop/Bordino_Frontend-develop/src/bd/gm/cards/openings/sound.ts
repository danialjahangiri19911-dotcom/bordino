/**
 * The openings' sounds (2026-12-12): made with Web Audio, no files. A browser lets audio start only
 * from a tap, and every opening plays its first sound from one. Off in the picker's demo, and when
 * the receiver turned sound off (kept on this phone).
 */

export type Sfx =
	| "pop"
	| "chime"
	| "sparkle"
	| "whoosh"
	| "thud"
	| "shutter"
	| "whir"
	| "tick"
	| "jackpot"
	| "lever"
	| "kiss"
	| "giggle"
	| "boing"
	| "snow"
	| "blow"
	| "tada"
	| "birthday"
	| "rustle"
	| "rip"
	| "squeak"
	| "yawn"
	| "woof"
	| "beat"
	| "bloom"
	| "crunch"
	| "shake"
	| "bell"
	| "putt";

const KEY = "bd-card-sound";
let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

export function soundOn(): boolean {
	try {
		return localStorage.getItem(KEY) !== "off";
	} catch {
		return true;
	}
}
export function setSoundOn(on: boolean) {
	try {
		localStorage.setItem(KEY, on ? "on" : "off");
	} catch {
		/* private mode: on for this visit */
	}
	if (!on) ctx?.suspend().catch(() => undefined);
}

function audio(): AudioContext | null {
	if (typeof window === "undefined") return null;
	try {
		const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctor) return null;
		ctx = ctx ?? new Ctor();
		if (ctx.state !== "running") ctx.resume().catch(() => undefined);
		return ctx;
	} catch {
		return null;
	}
}

function noise(c: AudioContext): AudioBuffer {
	if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
	const b = c.createBuffer(1, c.sampleRate, c.sampleRate);
	const d = b.getChannelData(0);
	for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
	noiseBuf = b;
	return b;
}

type Tone = { f: number; to?: number; at?: number; len?: number; type?: OscillatorType; gain?: number; vib?: number; attack?: number };
function tone(c: AudioContext, out: AudioNode, { f, to, at = 0, len = 0.15, type = "sine", gain = 0.12, vib = 0, attack = 0.01 }: Tone) {
	const t = c.currentTime + at;
	const o = c.createOscillator();
	const g = c.createGain();
	o.type = type;
	o.frequency.setValueAtTime(f, t);
	if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
	if (vib) {
		const l = c.createOscillator();
		const lg = c.createGain();
		l.frequency.value = 9;
		lg.gain.value = vib;
		l.connect(lg);
		lg.connect(o.frequency);
		l.start(t);
		l.stop(t + len + 0.05);
	}
	g.gain.setValueAtTime(0.0001, t);
	g.gain.exponentialRampToValueAtTime(gain, t + attack);
	g.gain.exponentialRampToValueAtTime(0.0001, t + len);
	o.connect(g);
	g.connect(out);
	o.start(t);
	o.stop(t + len + 0.05);
}

type Hiss = { at?: number; len?: number; gain?: number; type?: BiquadFilterType; f?: number; to?: number; q?: number; attack?: number };
function hiss(c: AudioContext, out: AudioNode, { at = 0, len = 0.2, gain = 0.15, type = "bandpass", f = 1500, to, q = 1, attack = 0.005 }: Hiss) {
	const t = c.currentTime + at;
	const s = c.createBufferSource();
	s.buffer = noise(c);
	s.loop = true;
	const fl = c.createBiquadFilter();
	fl.type = type;
	fl.Q.value = q;
	fl.frequency.setValueAtTime(f, t);
	if (to) fl.frequency.exponentialRampToValueAtTime(to, t + len);
	const g = c.createGain();
	g.gain.setValueAtTime(0.0001, t);
	g.gain.exponentialRampToValueAtTime(gain, t + attack);
	g.gain.exponentialRampToValueAtTime(0.0001, t + len);
	s.connect(fl);
	fl.connect(g);
	g.connect(out);
	s.start(t, Math.random() * 0.5);
	s.stop(t + len + 0.05);
}

const N = (semi: number) => 440 * 2 ** ((semi - 9) / 12); // semitones from C4… as A4 = 440 (0 = C4)

const PLAY: Record<Sfx, (c: AudioContext, o: AudioNode) => void> = {
	pop: (c, o) => {
		tone(c, o, { f: 700, to: 180, len: 0.12, gain: 0.2 });
		hiss(c, o, { len: 0.04, f: 3000, gain: 0.08 });
	},
	chime: (c, o) => [12, 16, 19, 24].forEach((s, i) => tone(c, o, { f: N(s + 12), at: i * 0.09, len: 0.9, type: "triangle", gain: 0.09 })),
	sparkle: (c, o) => Array.from({ length: 6 }, (_, i) => tone(c, o, { f: 1800 + Math.random() * 1800, at: i * 0.06, len: 0.25, type: "triangle", gain: 0.05 })),
	whoosh: (c, o) => hiss(c, o, { len: 0.45, f: 400, to: 3000, gain: 0.14, q: 0.8, attack: 0.12 }),
	thud: (c, o) => tone(c, o, { f: 140, to: 55, len: 0.25, gain: 0.3 }),
	shutter: (c, o) => {
		hiss(c, o, { len: 0.05, f: 2500, gain: 0.25, q: 2 });
		hiss(c, o, { at: 0.07, len: 0.06, f: 1800, gain: 0.2, q: 2 });
	},
	whir: (c, o) => tone(c, o, { f: 90, to: 140, len: 1.1, type: "sawtooth", gain: 0.03, vib: 20 }),
	tick: (c, o) => tone(c, o, { f: 1400, len: 0.03, type: "square", gain: 0.04 }),
	jackpot: (c, o) => {
		[0, 4, 7, 12, 7, 12, 16, 19].forEach((s, i) => tone(c, o, { f: N(s + 12), at: i * 0.08, len: 0.35, type: "square", gain: 0.04 }));
		Array.from({ length: 10 }, (_, i) => tone(c, o, { f: 2400 + (i % 3) * 300, at: 0.7 + i * 0.05, len: 0.12, type: "triangle", gain: 0.05 }));
	},
	lever: (c, o) => {
		hiss(c, o, { len: 0.25, f: 800, to: 300, gain: 0.1, q: 3 });
		tone(c, o, { at: 0.22, f: 200, to: 90, len: 0.15, gain: 0.2 });
	},
	kiss: (c, o) => {
		hiss(c, o, { len: 0.06, f: 3500, gain: 0.25, q: 4 });
		tone(c, o, { f: 600, to: 1500, len: 0.08, gain: 0.08 });
	},
	giggle: (c, o) => [0, 1, 2, 3, 4].forEach((i) => tone(c, o, { f: 700 - i * 40, to: 900 - i * 40, at: i * 0.13, len: 0.1, type: "triangle", gain: 0.1, vib: 40 })),
	boing: (c, o) => tone(c, o, { f: 160, to: 520, len: 0.35, type: "triangle", gain: 0.14, vib: 30 }),
	snow: (c, o) => {
		hiss(c, o, { len: 1.2, f: 6000, gain: 0.05, type: "highpass", attack: 0.3 });
		Array.from({ length: 5 }, (_, i) => tone(c, o, { f: 2600 + Math.random() * 1500, at: 0.1 + i * 0.18, len: 0.4, type: "sine", gain: 0.03 }));
	},
	blow: (c, o) => hiss(c, o, { len: 0.6, f: 500, to: 250, gain: 0.25, type: "lowpass", attack: 0.15 }),
	tada: (c, o) => {
		tone(c, o, { f: N(7), len: 0.14, type: "sawtooth", gain: 0.05 });
		tone(c, o, { f: N(12), at: 0.12, len: 0.14, type: "sawtooth", gain: 0.05 });
		[0, 4, 7, 12].forEach((s) => tone(c, o, { f: N(s + 12), at: 0.26, len: 0.9, type: "triangle", gain: 0.06 }));
	},
	// "Happy Birthday to You" (public domain), the first two lines
	birthday: (c, o) => {
		const song: [number, number][] = [[7, 0.75], [7, 0.25], [9, 1], [7, 1], [12, 1], [11, 2], [7, 0.75], [7, 0.25], [9, 1], [7, 1], [14, 1], [12, 2]];
		let at = 0;
		for (const [s, b] of song) {
			tone(c, o, { f: N(s), at, len: b * 0.32 + 0.1, type: "triangle", gain: 0.09 });
			at += b * 0.34;
		}
	},
	rustle: (c, o) => hiss(c, o, { len: 0.18, f: 4000, gain: 0.06, type: "highpass", attack: 0.03 }),
	rip: (c, o) => hiss(c, o, { len: 0.3, f: 1200, to: 4000, gain: 0.16, q: 1.5 }),
	squeak: (c, o) => tone(c, o, { f: 900, to: 1500, len: 0.12, type: "triangle", gain: 0.1 }),
	yawn: (c, o) => tone(c, o, { f: 520, to: 260, len: 0.7, type: "triangle", gain: 0.08, vib: 12, attack: 0.1 }),
	woof: (c, o) => {
		tone(c, o, { f: 420, to: 260, len: 0.14, type: "sawtooth", gain: 0.07 });
		hiss(c, o, { len: 0.12, f: 700, gain: 0.1, q: 2 });
	},
	beat: (c, o) => {
		tone(c, o, { f: 90, to: 50, len: 0.14, gain: 0.35 });
		tone(c, o, { f: 80, to: 45, at: 0.18, len: 0.16, gain: 0.25 });
	},
	bloom: (c, o) => [0, 2, 4, 7, 9, 12, 14, 16].forEach((s, i) => tone(c, o, { f: N(s + 12), at: i * 0.07, len: 0.8, type: "sine", gain: 0.06 })),
	crunch: (c, o) => hiss(c, o, { len: 0.12, f: 900, gain: 0.18, type: "lowpass", attack: 0.002 }),
	shake: (c, o) => [0, 0.08, 0.16].forEach((at) => hiss(c, o, { at, len: 0.06, f: 2000, gain: 0.08, q: 2 })),
	// the postman (2026-12-14): a bicycle bell rung twice, and a little scooter going putt-putt
	bell: (c, o) => [0, 0.22].forEach((at) => {
		tone(c, o, { f: 2350, at, len: 0.5, type: "sine", gain: 0.09 });
		tone(c, o, { f: 3110, at, len: 0.35, type: "sine", gain: 0.05 });
	}),
	putt: (c, o) => Array.from({ length: 9 }, (_, i) => tone(c, o, { f: 70 + (i % 2) * 12, at: i * 0.11, len: 0.07, type: "square", gain: 0.035 })),
};

/** Play one sound now (does nothing when sound is off or the phone has no Web Audio). */
export function sfx(kind: Sfx) {
	if (!soundOn()) return;
	const c = audio();
	if (!c) return;
	try {
		PLAY[kind](c, c.destination);
	} catch {
		/* a sound is never worth an error */
	}
}
