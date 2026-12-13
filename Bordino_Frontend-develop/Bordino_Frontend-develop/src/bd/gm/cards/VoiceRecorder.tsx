"use client";

import { useEffect, useRef, useState } from "react";

import { updateUrl } from "../../BackButton";
import Icon from "../../Icon";
import { fa } from "../../format";
import { Notice } from "../../ui";

import { gameErrorMessage } from "@/api/games/request";

export type Voice = { id: string; url: string; seconds: number };

const clock = (s: number) => `${fa(Math.floor(s / 60))}:${fa(String(Math.floor(s % 60)).padStart(2, "0"))}`;

/** The first format this browser records in (Chrome/Android: webm; Safari/iPhone: mp4). */
function recordType(): { mime: string; ext: string } | null {
	if (typeof window === "undefined" || typeof MediaRecorder === "undefined") return null;
	for (const [mime, ext] of [
		["audio/webm;codecs=opus", "webm"],
		["audio/webm", "webm"],
		["audio/mp4", "m4a"],
		["audio/ogg;codecs=opus", "ogg"],
	] as const)
		if (MediaRecorder.isTypeSupported?.(mime)) return { mime, ext };
	return { mime: "", ext: "webm" };
}

/** Inside the Bordino Android app: "old" before 1.9, which has no microphone permission (its page can
 * only pick a file). null outside the app. */
function bordinoApp(): "old" | "ok" | null {
	if (typeof navigator === "undefined") return null;
	const m = /BordinoApp\/(\d+)(?:\.(\d+))?/.exec(navigator.userAgent);
	if (!m) return null;
	return Number(m[1]) * 100 + Number(m[2] ?? 0) < 109 ? "old" : "ok";
}

/** How long a picked file plays (its metadata), or null when the phone cannot read it. */
function durationOf(file: Blob): Promise<number | null> {
	return new Promise((ok) => {
		const url = URL.createObjectURL(file);
		const a = new Audio();
		const done = (v: number | null) => {
			URL.revokeObjectURL(url);
			ok(v);
		};
		a.preload = "metadata";
		a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
		a.onerror = () => done(null);
		a.src = url;
		window.setTimeout(() => done(null), 5000);
	});
}

/**
 * «یه صدا برای …» (2026-12-12): record up to a minute here (the cassette turns while it records), listen
 * to it, record again or remove it — or pick an audio file (where the microphone is not allowed, e.g. an
 * older Bordino app). Each take is uploaded at once, so «بساز» only sends its id.
 */
export default function VoiceRecorder({
	voice,
	onChange,
	maxSeconds,
	maxBytes,
	upload,
}: {
	voice: Voice | null;
	onChange: (v: Voice | null) => void;
	maxSeconds: number;
	maxBytes: number;
	upload: (b: Blob, seconds: number, name: string) => Promise<Voice>;
}) {
	const [state, setState] = useState<"idle" | "asking" | "recording" | "uploading">("idle");
	const [secs, setSecs] = useState(0);
	const [problem, setProblem] = useState<string | null>(null);
	const recorder = useRef<MediaRecorder | null>(null);
	const stream = useRef<MediaStream | null>(null);
	const started = useRef(0);
	const timer = useRef<number | null>(null);
	const picker = useRef<HTMLInputElement>(null);
	const app = bordinoApp();
	const canRecord = app !== "old" && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!recordType();
	/** Why this browser cannot record (2026-12-13: the button used to vanish, which read as "no recording"). */
	const whyNot = () => {
		if (app === "old") return "برای ضبط صدا توی اپ، نسخهٔ جدید اپ بردینو رو بگیر (لینکش پایین همین‌جاست). تا اون موقع «آپلود فایل صوتی» رو بزن.";
		if (typeof window !== "undefined" && !window.isSecureContext)
			return "ضبط صدا فقط روی آدرس امن کار می‌کنه؛ سایت رو با https://lottery.bordino.co باز کن، یا «آپلود فایل صوتی» رو بزن.";
		return "این مرورگر اجازهٔ ضبط صدا نمی‌ده (مثلاً مرورگر داخل تلگرام یا اینستاگرام). لینک رو توی کروم یا سافاری باز کن، یا «آپلود فایل صوتی» رو بزن و یه صدای ضبط‌شده انتخاب کن.";
	};

	const stopTracks = () => {
		stream.current?.getTracks().forEach((t) => t.stop());
		stream.current = null;
		if (timer.current) window.clearInterval(timer.current);
		timer.current = null;
	};
	useEffect(() => () => {
		if (recorder.current?.state === "recording") recorder.current.stop();
		stopTracks();
	}, []);

	const send = async (blob: Blob, seconds: number, name: string) => {
		setState("uploading");
		try {
			onChange(await upload(blob, seconds, name));
			setProblem(null);
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setState("idle");
		}
	};

	const start = async () => {
		setProblem(null);
		const type = recordType();
		if (!type) return;
		setState("asking");
		try {
			stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
		} catch {
			setState("idle");
			setProblem(
				app
					? "اجازهٔ میکروفون داده نشد. از تنظیمات گوشی › برنامه‌ها › بردینو › مجوزها، میکروفون رو روشن کن؛ یا «فایل صوتی» رو بزن و یه صدای ضبط‌شده انتخاب کن."
					: "اجازهٔ میکروفون داده نشد. از تنظیمات مرورگر اجازه بده، یا «فایل صوتی» رو بزن و یه صدای ضبط‌شده انتخاب کن.",
			);
			return;
		}
		const chunks: Blob[] = [];
		const rec = new MediaRecorder(stream.current, type.mime ? { mimeType: type.mime, audioBitsPerSecond: 48000 } : undefined);
		recorder.current = rec;
		rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
		rec.onstop = () => {
			const seconds = Math.min(maxSeconds, (Date.now() - started.current) / 1000);
			stopTracks();
			const blob = new Blob(chunks, { type: rec.mimeType || type.mime || "audio/webm" });
			if (seconds < 1 || !blob.size) {
				setState("idle");
				setProblem("صدایی ضبط نشد؛ دوباره امتحان کن.");
				return;
			}
			void send(blob, seconds, `voice.${type.ext}`);
		};
		started.current = Date.now();
		setSecs(0);
		rec.start(500);
		setState("recording");
		timer.current = window.setInterval(() => {
			const s = (Date.now() - started.current) / 1000;
			setSecs(s);
			if (s >= maxSeconds && rec.state === "recording") rec.stop();
		}, 250);
	};
	const stop = () => {
		if (recorder.current?.state === "recording") recorder.current.stop();
	};
	const pick = async (file: File) => {
		setProblem(null);
		if (file.size > maxBytes) {
			setProblem("این فایل خیلی بزرگه؛ یه صدای کوتاه‌تر (تا یه دقیقه) انتخاب کن.");
			return;
		}
		const d = await durationOf(file);
		if (d !== null && d > maxSeconds + 1) {
			setProblem(`این صدا ${fa(Math.round(d))} ثانیه‌ست؛ حداکثر ${fa(maxSeconds)} ثانیه.`);
			return;
		}
		void send(file, d ?? 0, file.name || "voice");
	};

	const recording = state === "recording";
	return (
		<div className="gmc-rec">
			<div className="gmc-player gmc-preview" style={{ blockSize: "auto", minBlockSize: 0 }}>
				<div className="gmc-tape" data-playing={recording || undefined} aria-hidden="true">
					<span className="gmc-tape-label">{recording ? "در حال ضبط…" : voice ? "صدات آماده‌ست" : "نوار صدا"}</span>
					<span className="gmc-tape-window">
						<span className="gmc-reel" />
						<span className="gmc-reel" />
					</span>
				</div>
			</div>
			{recording ? (
				<p className="gmc-rec-time" aria-live="off">
					{clock(secs)} <small className="bd-muted">/ {clock(maxSeconds)}</small>
				</p>
			) : null}
			{voice && !recording ? (
				<div className="gmc-rec-preview">
					<span className="bd-muted">پیش‌نمایش صدات{voice.seconds ? ` · ${clock(voice.seconds)}` : ""}</span>
					<audio controls src={voice.url} preload="metadata" aria-label="پیش‌نمایش صدای ضبط‌شده" />
				</div>
			) : null}
			<div className="gmc-rec-row">
				{recording ? (
					<button type="button" className="gmc-rec-btn" data-on onClick={stop}>
						<Icon name="square" /> تموم شد
					</button>
				) : (
					<button
						type="button"
						className="gmc-rec-btn"
						onClick={() => (canRecord ? void start() : setProblem(whyNot()))}
						disabled={state !== "idle"}
						aria-busy={state !== "idle"}
						data-off={canRecord ? undefined : ""}
					>
						{state === "uploading" ? <Icon name="loader-circle" className="bd-spin" /> : <span className="gmc-rec-dot" aria-hidden="true" />}
						{state === "uploading" ? "در حال آماده کردن…" : state === "asking" ? "اجازهٔ میکروفون…" : voice ? "دوباره ضبط کن" : "ضبط صدا"}
					</button>
				)}
				{!recording ? (
					<button type="button" className="bd-secondary" onClick={() => picker.current?.click()} disabled={state !== "idle"}>
						<Icon name="upload" /> آپلود فایل صوتی
					</button>
				) : null}
				{voice && !recording ? (
					<button type="button" className="bd-text-btn" onClick={() => onChange(null)}>
						<Icon name="trash-2" /> حذف
					</button>
				) : null}
			</div>
			{app === "old" ? (
				<small className="bd-muted">
					برای ضبط صدا توی اپ، نسخهٔ جدید اپ بردینو رو بگیر؛ تا اون موقع یه صدای ضبط‌شده (تا یه دقیقه) انتخاب کن.{" "}
					<a href={updateUrl()} target="_blank" rel="noopener noreferrer">
						دریافت نسخهٔ جدید
					</a>
				</small>
			) : (
				<small className="bd-muted">
					{canRecord
						? `«ضبط صدا» رو بزن و حرفت رو بگو (تا ${fa(maxSeconds)} ثانیه)، یا یه فایل صوتی آپلود کن. قبل از ساختن کارت گوشش کن؛ خوشت نیومد، دوباره ضبط کن یا حذفش کن.`
						: "این‌جا ضبط مستقیم نمی‌شه؛ «آپلود فایل صوتی» رو بزن (تا یه دقیقه)."}
				</small>
			)}
			<input
				ref={picker}
				type="file"
				accept="audio/*"
				hidden
				onChange={(e) => {
					const f = e.target.files?.[0];
					e.target.value = "";
					if (f) void pick(f);
				}}
			/>
			{problem ? <Notice>{problem}</Notice> : null}
		</div>
	);
}
