"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useBackHandler } from "../../back";
import Icon from "../../Icon";
import { fa } from "../../format";
import { type Frame, MAX_ZOOM, PhotoError, rotateQuarter, zoomAround } from "../../photo";

/** The frame's shapes: width / height. */
export const SHAPES: { id: string; label: string; ratio: number }[] = [
	{ id: "square", label: "مربع", ratio: 1 },
	{ id: "portrait", label: "عمودی ۴:۵", ratio: 4 / 5 },
	{ id: "landscape", label: "افقی ۴:۳", ratio: 4 / 3 },
];
/** The shape each card shows its photos in best (the film is wide; everything else square). */
export const shapeFor = (kind?: string) => (kind === "story" ? 4 / 3 : 1);

const OUT_LONG = 1280; // px on the long side of the cut picture (sharp on a phone, small to send)

interface Box {
	w: number;
	h: number;
	left: number;
	top: number;
	fw: number;
	fh: number;
}

function boxOf(w: number, h: number, ratio: number): Box {
	const room = { w: Math.max(120, Math.min(w, 520) - 32), h: Math.max(120, h - 32) };
	const fw = Math.min(room.w, room.h * ratio);
	const fh = fw / ratio;
	return { w, h, fw, fh, left: (w - fw) / 2, top: (h - fh) / 2 };
}
const cover = (photo: HTMLCanvasElement, b: Box) => Math.max(b.fw / photo.width, b.fh / photo.height);
function fitted(photo: HTMLCanvasElement, b: Box): Frame {
	const scale = cover(photo, b);
	return { scale, x: (b.w - photo.width * scale) / 2, y: (b.h - photo.height * scale) / 2 };
}
/** The photo always covers the frame: zoom between «cover» and MAX_ZOOM × cover, no gap inside it. */
function clamp(f: Frame, photo: HTMLCanvasElement, b: Box): Frame {
	const min = cover(photo, b);
	const scale = Math.min(min * MAX_ZOOM, Math.max(min, f.scale));
	return {
		scale,
		x: Math.min(b.left, Math.max(b.left + b.fw - photo.width * scale, f.x)),
		y: Math.min(b.top, Math.max(b.top + b.fh - photo.height * scale, f.y)),
	};
}
/** Exactly what is inside the frame, as a JPEG (OUT_LONG px on its long side, never enlarged). */
function cut(photo: HTMLCanvasElement, f: Frame, b: Box): Promise<Blob> {
	const sw = b.fw / f.scale;
	const sh = b.fh / f.scale;
	const k = Math.min(1, OUT_LONG / Math.max(sw, sh));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(sw * k));
	canvas.height = Math.max(1, Math.round(sh * k));
	const ctx = canvas.getContext("2d");
	if (!ctx) return Promise.reject(new PhotoError("ساختن عکس نشد؛ دوباره امتحان کن."));
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(photo, (b.left - f.x) / f.scale, (b.top - f.y) / f.scale, sw, sh, 0, 0, canvas.width, canvas.height);
	return new Promise((ok, fail) => canvas.toBlob((blob) => (blob ? ok(blob) : fail(new PhotoError("ساختن عکس نشد؛ دوباره امتحان کن."))), "image/jpeg", 0.88));
}

interface Props {
	/** The chosen photo, opened and shrunk (photo.ts openPhoto). */
	photo: HTMLCanvasElement;
	/** The shape it opens on (width / height). */
	ratio: number;
	/** «عکس ۲ از ۳» when several were picked at once. */
	count?: { at: number; of: number };
	/** The cut picture, or null: «بدون برش» (the whole photo, as before). */
	onDone: (picture: Blob | null) => void;
	onCancel: () => void;
}

/**
 * «برش عکس» (2026-12-14): the profile photo's framing (drag, pinch or the mouse wheel / + −, double-tap,
 * a quarter turn) with a square, portrait or landscape frame instead of the circle. ✓ keeps exactly what
 * is inside the frame; «بدون برش» keeps the whole photo.
 */
export default function PhotoCrop({ photo: chosen, ratio: first, count, onDone, onCancel }: Readonly<Props>) {
	const [photo, setPhoto] = useState(chosen);
	const [ratio, setRatio] = useState(first);
	const [box, setBox] = useState<Box | null>(null);
	const [frame, setFrame] = useState<Frame | null>(null);
	const [saving, setSaving] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const stage = useRef<HTMLDivElement>(null);
	const holder = useRef<HTMLDivElement>(null);
	const live = useRef<{ frame: Frame | null; box: Box | null }>({ frame: null, box: null });
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
	const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
	const moved = useRef(0);

	useEffect(() => setPhoto(chosen), [chosen]);

	const apply = useCallback(
		(next: Frame) => {
			const b = live.current.box;
			if (!b) return;
			const f = clamp(next, photo, b);
			live.current.frame = f;
			setFrame(f);
		},
		[photo],
	);

	useLayoutEffect(() => {
		const el = stage.current;
		if (!el) return;
		const measure = () => {
			const r = el.getBoundingClientRect();
			const b = boxOf(r.width, r.height, ratio);
			live.current.box = b;
			setBox(b);
			const f = fitted(photo, b);
			live.current.frame = f;
			setFrame(f);
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, [photo, ratio]);

	useEffect(() => {
		const el = holder.current;
		if (!el) return;
		photo.className = "bd-photo-img";
		el.replaceChildren(photo);
	}, [photo]);

	useBackHandler(true, () => !saving && onCancel());

	useEffect(() => {
		const prev = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		stage.current?.focus();
		return () => {
			document.body.style.overflow = prev;
		};
	}, []);

	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const f = live.current.frame;
			if (!f) return;
			const r = el.getBoundingClientRect();
			apply(zoomAround(f, f.scale * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top));
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [apply]);

	const local = (e: { clientX: number; clientY: number }) => {
		const r = stage.current!.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};
	const zoomBy = (k: number) => {
		const f = live.current.frame;
		const b = live.current.box;
		if (f && b) apply(zoomAround(f, f.scale * k, b.w / 2, b.h / 2));
	};
	const doubleTap = (x: number, y: number) => {
		const f = live.current.frame;
		const b = live.current.box;
		if (!f || !b) return;
		const min = cover(photo, b);
		apply(f.scale > min * 1.05 ? fitted(photo, b) : zoomAround(f, min * 2.5, x, y));
	};
	const confirm = async () => {
		const f = live.current.frame;
		const b = live.current.box;
		if (!f || !b || saving) return;
		setSaving(true);
		try {
			onDone(await cut(photo, f, b));
		} catch (e) {
			setSaving(false);
			setProblem(e instanceof PhotoError ? e.message : "ساختن عکس نشد؛ دوباره امتحان کن.");
		}
	};

	return (
		<div className="bd-photo-editor gmc-crop" role="dialog" aria-modal="true" aria-label="برش عکس">
			<p className="bd-photo-hint">
				{count && count.of > 1 ? <b>عکس {fa(count.at)} از {fa(count.of)} · </b> : null}
				عکس رو بکش؛ با دو انگشت بزرگ و کوچک کن.
			</p>
			<div
				ref={stage}
				className="bd-photo-stage"
				dir="ltr"
				tabIndex={0}
				aria-label="کادر عکس؛ کلیدهای جهت برای جابه‌جایی، + و − برای بزرگ‌نمایی"
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					pointers.current.set(e.pointerId, local(e));
					pinch.current = null;
					if (pointers.current.size === 1) moved.current = 0;
				}}
				onPointerMove={(e) => {
					const p = pointers.current.get(e.pointerId);
					const f = live.current.frame;
					if (!p || !f) return;
					const now = local(e);
					pointers.current.set(e.pointerId, now);
					if (pointers.current.size === 1) {
						moved.current += Math.abs(now.x - p.x) + Math.abs(now.y - p.y);
						apply({ ...f, x: f.x + now.x - p.x, y: f.y + now.y - p.y });
						return;
					}
					const [a, b] = [...pointers.current.values()];
					const dist = Math.hypot(a.x - b.x, a.y - b.y);
					const mx = (a.x + b.x) / 2;
					const my = (a.y + b.y) / 2;
					const prev = pinch.current;
					pinch.current = { dist, mx, my };
					moved.current += 100;
					if (!prev || !prev.dist) return;
					const z = zoomAround(f, f.scale * (dist / prev.dist), mx, my);
					apply({ ...z, x: z.x + mx - prev.mx, y: z.y + my - prev.my });
				}}
				onPointerUp={(e) => {
					const p = pointers.current.get(e.pointerId);
					pointers.current.delete(e.pointerId);
					pinch.current = null;
					if (!p || pointers.current.size || moved.current > 12) return;
					const t = Date.now();
					const last = lastTap.current;
					if (last && t - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 30) {
						lastTap.current = null;
						doubleTap(p.x, p.y);
					} else lastTap.current = { t, x: p.x, y: p.y };
				}}
				onPointerCancel={(e) => {
					pointers.current.delete(e.pointerId);
					pinch.current = null;
				}}
				onKeyDown={(e) => {
					const f = live.current.frame;
					if (!f) return;
					const step = e.shiftKey ? 40 : 12;
					const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
					if (moves[e.key]) {
						e.preventDefault();
						apply({ ...f, x: f.x + moves[e.key][0], y: f.y + moves[e.key][1] });
					} else if (e.key === "+" || e.key === "=") zoomBy(1.15);
					else if (e.key === "-") zoomBy(1 / 1.15);
					else if (e.key === "Enter") void confirm();
					else if (e.key === "Escape") onCancel();
				}}
			>
				<div
					ref={holder}
					className="bd-photo-holder"
					style={frame ? { width: photo.width * frame.scale, height: photo.height * frame.scale, transform: `translate(${frame.x}px, ${frame.y}px)` } : { visibility: "hidden" }}
				/>
				{box ? <span className="bd-photo-ring gmc-crop-frame" aria-hidden="true" style={{ left: box.left, top: box.top, width: box.fw, height: box.fh }} /> : null}
			</div>
			<div className="gmc-crop-shapes" role="radiogroup" aria-label="شکل کادر">
				{SHAPES.map((s) => (
					<button key={s.id} type="button" role="radio" aria-checked={Math.abs(ratio - s.ratio) < 0.01} className="gmc-crop-shape" onClick={() => setRatio(s.ratio)}>
						<span className="gmc-crop-icon" style={{ aspectRatio: String(s.ratio) }} aria-hidden="true" />
						{s.label}
					</button>
				))}
				<button type="button" className="gmc-crop-shape gmc-crop-skip" onClick={() => onDone(null)} disabled={saving}>
					بدون برش
				</button>
			</div>
			{problem ? (
				<p className="bd-photo-problem" role="alert">
					{problem}
				</p>
			) : null}
			<div className="bd-photo-bar">
				<button type="button" className="bd-photo-btn bd-photo-done" aria-label="تأیید برش عکس" onClick={() => void confirm()} disabled={saving || !frame}>
					{saving ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="check" />}
				</button>
				<button
					type="button"
					className="bd-photo-btn bd-photo-round"
					aria-label="چرخاندن عکس"
					disabled={saving}
					onClick={() => {
						setProblem(null);
						setPhoto((p) => rotateQuarter(p));
					}}
				>
					<Icon name="rotate-cw" />
				</button>
				<button type="button" className="bd-photo-btn" onClick={onCancel} disabled={saving}>
					<Icon name="x" /> {count && count.of > 1 ? "این یکی نه" : "انصراف"}
				</button>
			</div>
		</div>
	);
}
