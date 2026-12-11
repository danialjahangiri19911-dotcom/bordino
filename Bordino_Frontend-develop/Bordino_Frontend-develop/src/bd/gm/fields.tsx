"use client";

/** The editor's form pieces (2026-12-11: shared by the full editor and the personal builder). */

import { type ReactNode, useEffect, useRef, useState } from "react";

import dynamic from "next/dynamic";

import Icon from "../Icon";
import { LocationError, currentPosition } from "../missions/mystery";
import { Notice } from "../ui";
import { type Stage, uploadImage } from "./api";
import NumberInput from "./NumberInput";

import { gameErrorMessage } from "@/api/games/request";

// The map (Leaflet) only in the browser, and only once a stage's place is edited.
const MapPicker = dynamic(() => import("./MapPicker"), {
	ssr: false,
	loading: () => (
		<div className="gm-map gm-map-loading">در حال باز کردن نقشه…</div>
	),
});

const DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const toLatin = (s: string) =>
	s
		.replace(/[۰-۹]/g, (d) => String(DIGITS.indexOf(d)))
		.replace(/٫/g, ".")
		.replace(/،/g, ",");

/** «35.7001, 51.3912» (as copied from Google Maps or Neshan) → [lat, lng]. */
function parsePoint(text: string): [number, number] | null {
	const numbers = toLatin(text).match(/-?\d+(?:\.\d+)?/g);
	return numbers && numbers.length === 2
		? [Number(numbers[0]), Number(numbers[1])]
		: null;
}

export const lines = (s: string) =>
	s
		.split("\n")
		.map((x) => x.trim())
		.filter(Boolean);

export function Field({
	label,
	hint,
	problem,
	children,
}: {
	label: string;
	hint?: string;
	/** What is missing here (shown under the field, which is marked). */
	problem?: string;
	children: ReactNode;
}) {
	return (
		<label className="rt-field gm-field" data-problem={problem ? true : undefined}>
			<span>{label}</span>
			{children}
			{hint ? <small className="bd-muted">{hint}</small> : null}
			{problem ? <small className="gm-field-problem" role="alert"><Icon name="circle-alert" /> {problem}</small> : null}
		</label>
	);
}

export function ImagePick({
	value,
	onChange,
	disabled,
}: {
	value: string | null;
	onChange: (name: string | null) => void;
	disabled: boolean;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	return (
		<div className="gm-image">
			{value ? <img src={`/media/${value}`} alt="" /> : null}
			<input
				ref={input}
				type="file"
				accept="image/jpeg,image/png,image/webp"
				hidden
				onChange={async (e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (!file) return;
					setBusy(true);
					setProblem(null);
					try {
						onChange((await uploadImage(file)).name);
					} catch (err) {
						setProblem(gameErrorMessage(err));
					} finally {
						setBusy(false);
					}
				}}
			/>
			<div className="bd-actions">
				<button
					type="button"
					className="bd-secondary"
					disabled={disabled || busy}
					onClick={() => input.current?.click()}
				>
					<Icon
						name={busy ? "loader-circle" : "image"}
						className={busy ? "bd-spin" : undefined}
					/>{" "}
					{value ? "عوض کردن تصویر" : "افزودن تصویر"}
				</button>
				{value ? (
					<button
						type="button"
						className="bd-text-btn"
						disabled={disabled}
						onClick={() => onChange(null)}
					>
						حذف تصویر
					</button>
				) : null}
			</div>
			<small className="bd-muted gm-copyright">
				فقط تصویری که خودت گرفته‌ای یا اجازهٔ استفاده‌اش را داری؛ حق نشر دیگران
				را رعایت کن.
			</small>
			{problem ? <Notice>{problem}</Notice> : null}
		</div>
	);
}

export function PointField({
	stage,
	set,
	disabled,
}: {
	stage: Stage;
	set: (patch: Partial<Stage>) => void;
	disabled: boolean;
}) {
	const [text, setText] = useState(
		stage.lat !== null && stage.lng !== null
			? `${stage.lat}, ${stage.lng}`
			: "",
	);
	const [problem, setProblem] = useState<string | null>(null);
	useEffect(
		() =>
			setText(
				stage.lat !== null && stage.lng !== null
					? `${stage.lat}, ${stage.lng}`
					: "",
			),
		[stage.id],
	); // eslint-disable-line react-hooks/exhaustive-deps
	const here = async () => {
		setProblem(null);
		try {
			const p = await currentPosition();
			const lat = Math.round(p.lat * 1e6) / 1e6;
			const lng = Math.round(p.lng * 1e6) / 1e6;
			setText(`${lat}, ${lng}`);
			set({ lat, lng });
		} catch (e) {
			setProblem(e instanceof LocationError ? e.message : "موقعیت پیدا نشد.");
		}
	};
	return (
		<div className="gm-point">
			<div className="gm-field">
				<span>محل روی نقشه</span>
				<MapPicker
					lat={stage.lat}
					lng={stage.lng}
					radius={stage.radius_m}
					disabled={disabled}
					onPick={(lat, lng) => {
						setText(`${lat}, ${lng}`);
						set({ lat, lng });
					}}
				/>
				<small className="bd-muted">
					روی نقشه بزن تا نشانگر آنجا برود، یا نشانگر را بکش. دایره، شعاعی است
					که بازیکن باید در آن باشد.
				</small>
			</div>
			<Field
				label="مختصات محل"
				hint="یا عددها را از گوگل‌مپ یا نشان اینجا بچسبان، یا وقتی آنجایی «موقعیت فعلی من» را بزن."
			>
				<input
					dir="ltr"
					value={text}
					disabled={disabled}
					placeholder="35.700100, 51.391200"
					onChange={(e) => {
						setText(e.target.value);
						const p = parsePoint(e.target.value);
						if (p) set({ lat: p[0], lng: p[1] });
						if (!e.target.value.trim()) set({ lat: null, lng: null });
					}}
				/>
			</Field>
			<div className="bd-actions">
				<button
					type="button"
					className="bd-secondary"
					disabled={disabled}
					onClick={() => void here()}
				>
					<Icon name="map-pin" /> موقعیت فعلی من
				</button>
				{stage.lat !== null && stage.lng !== null ? (
					<a
						className="bd-text-btn"
						href={`https://neshan.org/maps/@${stage.lat},${stage.lng},17z`}
						target="_blank"
						rel="noopener noreferrer"
					>
						دیدن روی نقشه →
					</a>
				) : null}
			</div>
			<Field label="شعاع پذیرش (متر)" hint="وسط شهر ۸۰ تا ۱۵۰ متر مناسب است.">
				<NumberInput
					min={20}
					max={2000}
					fallback={100}
					value={stage.radius_m}
					disabled={disabled}
					onValue={(n) => set({ radius_m: n ?? 100 })}
				/>
			</Field>
			{problem ? <Notice>{problem}</Notice> : null}
		</div>
	);
}

