"use client";

import { type ChangeEvent, useEffect, useRef, useState } from "react";

import Link from "next/link";

import AvatarEditor from "../AvatarEditor";
import { avatarSrc, avatarsFor } from "../avatars";
import Icon from "../Icon";
import { useBackHandler } from "../back";
import { useGmProfile } from "../gm/api";
import { updateUrl } from "../BackButton";
import { openPhoto, PhotoError, UNREADABLE } from "../photo";
import { errorInfo, newAttempt, trace } from "../trace";
import { AppShell, LoadState, ProfileRow, R, useProfileSync } from "../ui";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";
import { CUSTOMER_URLS } from "@/api/urls";
import type { ResponseApiData } from "@/libs/http/interfaces";
import signOut from "@/libs/http/signOut";
import useMutate from "@/libs/http/useMutate";
import useUserStore from "@/libs/stores/userStore";

type ImageAnswer = ResponseApiData<{ image_url: string | null }>;

/**
 * «انتخاب آواتار» (2026-12-01): the 50 avatars for the player's gender (all 100 while it is not set),
 * the current one marked. Picking one saves it on the server, in place of a photo.
 */
function AvatarGrid({ current, gender, onClose, onPicked }: { current?: string; gender?: string | null; onClose: () => void; onPicked: (imageUrl: string | null) => void }) {
	const queryClient = useQueryClient();
	const [picking, setPicking] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const save = useMutate<ResponseApiData<{ image_url: string | null }>, { avatar: string }>({
		url: `${CUSTOMER_URLS.PROFILE}/`,
		method: "PATCH",
		onSuccess: (data) => {
			onPicked(data?.result?.image_url ?? null);
			queryClient.invalidateQueries();
		},
		onError: (e) => {
			setPicking(null);
			setProblem(`آواتار ذخیره نشد: ${gameErrorMessage(e)}`);
		},
	});
	useBackHandler(!save.isSending, onClose);
	const keys = avatarsFor(gender);
	return (
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && !save.isSending && onClose()}>
			<div className="bd-sheet bd-avatar-sheet" role="dialog" aria-modal="true" aria-labelledby="avatar-grid-title">
				<p className="bd-sheet-title" id="avatar-grid-title">
					انتخاب آواتار
				</p>
				<div className="bd-avatar-grid" role="listbox" aria-label="آواتارها">
					{keys.map((key, i) => {
						const on = (picking ?? current) === key;
						return (
							<button
								key={key}
								type="button"
								role="option"
								aria-selected={on}
								aria-label={`آواتار ${i + 1}`}
								className="bd-avatar-option"
								disabled={save.isSending}
								onClick={() => {
									if (key === current) return onClose();
									setProblem(null);
									setPicking(key);
									save.submitHandler({ avatar: key });
								}}
							>
								<img src={avatarSrc(key)} alt="" loading="lazy" decoding="async" width={64} height={64} />
								{on ? (
									<span className="bd-avatar-option-mark" aria-hidden="true">
										{picking === key && save.isSending ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="check" />}
									</span>
								) : null}
							</button>
						);
					})}
				</div>
				{problem ? (
					<p className="bd-host-problem" role="alert">
						{problem}
					</p>
				) : null}
				<button type="button" className="bd-sheet-item bd-sheet-cancel" disabled={save.isSending} onClick={onClose}>
					انصراف
				</button>
			</div>
		</div>
	);
}

/**
 * The profile photo, as in Telegram: a tap opens a menu (gallery, camera, remove), a chosen photo
 * opens full screen to frame it, and the avatar shows the new photo at once while it uploads.
 */
function AvatarPicker({ image, hasPhoto, avatar, gender }: { image?: string | null; hasPhoto?: boolean; avatar?: string; gender?: string | null }) {
	const queryClient = useQueryClient();
	const setUser = useUserStore((s) => s.setUser);
	const [menu, setMenu] = useState(false);
	const [avatars, setAvatars] = useState(false);
	const [confirmRemove, setConfirmRemove] = useState(false);
	const [opening, setOpening] = useState(false);
	const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
	const [preview, setPreview] = useState<string | null>(null);
	// The last framed picture, kept so a failed upload can be sent again without framing it again.
	const [lastPicture, setLastPicture] = useState<Blob | null>(null);
	const imageWhenSent = useRef<string | null | undefined>(undefined);
	const [problem, setProblem] = useState<string | null>(null);
	// With «problem»: a link that solves it (an older Android app: its new version).
	const [problemLink, setProblemLink] = useState<{ href: string; label: string } | null>(null);
	const gallery = useRef<HTMLInputElement>(null);
	const camera = useRef<HTMLInputElement>(null);
	// Traced, step by step (bd/trace.ts → «بردینو ادمین»): one attempt from the menu to the server's answer.
	const attempt = useRef("");
	const step = (name: string, data: Record<string, unknown> = {}, level: "info" | "error" = "info") => trace("profile_photo", attempt.current, name, data, level);
	// A picker that comes back with no file (closed, or never opened: a WebView without the permission).
	const picking = useRef<{ via: string; at: number } | null>(null);
	useEffect(() => {
		const back = () => {
			if (document.visibilityState === "hidden" || !picking.current) return;
			const pending = picking.current;
			window.setTimeout(() => {
				if (picking.current === pending) {
					step("pick_nothing", { via: pending.via, after_ms: Date.now() - pending.at });
					picking.current = null;
				}
			}, 1500);
		};
		window.addEventListener("focus", back);
		document.addEventListener("visibilitychange", back);
		return () => {
			window.removeEventListener("focus", back);
			document.removeEventListener("visibilitychange", back);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	const upload = useMutate<ImageAnswer, FormData>({
		url: CUSTOMER_URLS.PROFILE_IMAGE,
		method: "PATCH",
		onSuccess: (data) => {
			step("upload_ok", { image: !!data?.result?.image_url });
			if (data?.result?.image_url) setUser({ image_url: data.result.image_url });
			setLastPicture(null);
			queryClient.invalidateQueries();
		},
		onError: (e) => {
			step("upload_failed", { status: (e as { response?: { status?: number } })?.response?.status ?? null, message: gameErrorMessage(e).slice(0, 300) }, "error");
			setPreview(null);
			setProblem(`عکس ذخیره نشد: ${gameErrorMessage(e)}`);
		},
	});
	const remove = useMutate<ImageAnswer, undefined>({
		url: CUSTOMER_URLS.PROFILE_IMAGE,
		method: "DELETE",
		onSuccess: () => {
			setUser({ image_url: "" });
			setPreview(null);
			setMenu(false);
			setConfirmRemove(false);
			queryClient.invalidateQueries();
		},
		onError: (e) => {
			setMenu(false);
			setConfirmRemove(false);
			setProblem(`عکس حذف نشد: ${gameErrorMessage(e)}`);
		},
	});
	const busy = upload.isSending || remove.isSending || opening;

	// The preview stays until the server's address for the new photo has loaded (no flash of the old one).
	useEffect(() => {
		if (!preview || upload.isSending || lastPicture) return;
		if (!image || image === imageWhenSent.current) return;
		const shown = new Image();
		shown.onload = () => setPreview(null);
		shown.src = image;
	}, [image, preview, upload.isSending, lastPicture]);
	useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

	// Android Back closes the menu (the editor handles its own).
	useBackHandler(menu, () => (confirmRemove ? setConfirmRemove(false) : setMenu(false)));

	useEffect(() => {
		if (!menu) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [menu]);

	const send = (picture: Blob) => {
		setProblem(null);
		setLastPicture(picture);
		imageWhenSent.current = image;
		setPreview(URL.createObjectURL(picture));
		const form = new FormData();
		form.append("image", picture, "avatar.jpg");
		form.append("trace_attempt", attempt.current);
		step("upload_start", { size: picture.size, type: picture.type, online: navigator.onLine });
		upload.submitHandler(form);
	};

	const choose = async (event: ChangeEvent<HTMLInputElement>) => {
		const input = event.target;
		const file = input.files?.[0];
		picking.current = null;
		setMenu(false);
		if (!attempt.current) attempt.current = newAttempt();
		if (!file) {
			step("chose_nothing", { via: input === camera.current ? "camera" : "gallery", files: input.files?.length ?? null });
			return;
		}
		step("chosen", { via: input === camera.current ? "camera" : "gallery" });
		setProblem(null);
		setOpening(true);
		try {
			setPhoto(await openPhoto(file, (name, data, level) => step(name, data, level)));
			step("editor_open");
		} catch (e) {
			let message = e instanceof PhotoError ? e.message : "این عکس باز نشد؛ دوباره امتحان کن یا عکس دیگری انتخاب کن.";
			// The Android app before 1.5 hands the page photos it may not read (Android 13+ galleries):
			// 1.5 copies them first. The fix is the new app, not another photo.
			const app = /BordinoApp\/(\d+)\.(\d+)/.exec(navigator.userAgent);
			const oldApp = !!app && Number(app[1]) * 100 + Number(app[2]) < 105;
			if (message === UNREADABLE && oldApp) {
				message = "اپ بردینوی این گوشی اجازهٔ خواندن عکس‌های گالری را ندارد؛ این مشکل در نسخهٔ جدید اپ حل شده. اپ را به‌روز کن (یا تا آن موقع، عکس را از مرورگر گوشی در lottery.bordino.co عوض کن).";
				setProblemLink({ href: updateUrl(), label: "دریافت نسخهٔ جدید" });
			} else setProblemLink(null);
			step("open_failed", { shown: message, old_app: oldApp, ...errorInfo(e) }, "error");
			setProblem(message);
		} finally {
			setOpening(false);
			// Cleared only after the file was read (some WebViews lose the file once the input is reset);
			// cleared at all so the same photo can be chosen again.
			input.value = "";
		}
	};

	const src = preview ?? image;
	return (
		<>
			<div className="bd-avatar-block">
				<button
					type="button"
					className="rt-profile-avatar bd-avatar-picker"
					aria-label={src ? "عکس پروفایل؛ تغییر یا حذف" : "گذاشتن عکس پروفایل"}
					aria-haspopup="menu"
					aria-expanded={menu}
					aria-busy={busy}
					onClick={() => {
						setConfirmRemove(false);
						setMenu(true);
						attempt.current = newAttempt();
						step("menu_open", { has_image: !!src });
					}}
				>
					{src ? <img src={src} alt="" /> : <Icon name="user-round" />}
					{busy ? (
						<span className="bd-avatar-progress" aria-hidden="true">
							<Icon name="loader-circle" className="bd-spin" />
						</span>
					) : null}
					<span className="bd-avatar-badge" aria-hidden="true">
						<Icon name="camera" />
					</span>
				</button>
				<span className="bd-avatar-status" role="status">
					{opening ? "در حال باز کردن عکس…" : upload.isSending ? "در حال ذخیرهٔ عکس…" : remove.isSending ? "در حال حذف عکس…" : ""}
				</span>
				{/* Plain «image/*»: phones list HEIC/AVIF photos as images, and extensions mixed into accept make
				    some Android choosers open a file browser (or nothing) instead of the gallery. The file's real
				    format is read from its bytes (photo.ts openPhoto), never from its name or type. */}
				<input ref={gallery} type="file" accept="image/*" className="bd-visually-hidden" tabIndex={-1} aria-hidden="true" onChange={choose} />
				<input ref={camera} type="file" accept="image/*" capture="user" className="bd-visually-hidden" tabIndex={-1} aria-hidden="true" onChange={choose} />
			</div>
			{problem ? (
				<div className="bd-toast" role="alert">
					<span>{problem}</span>
					{problemLink ? (
						<a className="bd-toast-action" href={problemLink.href}>
							{problemLink.label}
						</a>
					) : null}
					{lastPicture && !upload.isSending ? (
						<button type="button" className="bd-toast-action" onClick={() => send(lastPicture)}>
							تلاش دوباره
						</button>
					) : null}
					<button type="button" className="bd-toast-close" aria-label="بستن پیام" onClick={() => setProblem(null)}>
						<Icon name="x" />
					</button>
				</div>
			) : null}
			{menu ? (
				<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && setMenu(false)}>
					<div className="bd-sheet" role="menu" aria-label="عکس پروفایل">
						{confirmRemove ? (
							<>
								<p className="bd-sheet-title">عکس پروفایل حذف شود؟</p>
								<button type="button" role="menuitem" className="bd-sheet-item bd-sheet-danger" disabled={remove.isSending} onClick={() => remove.mutateWithoutPayload()}>
									<Icon name="trash-2" /> {remove.isSending ? "در حال حذف…" : "بله، حذف کن"}
								</button>
								<button type="button" role="menuitem" className="bd-sheet-item" autoFocus onClick={() => setConfirmRemove(false)}>
									<Icon name="arrow-left" /> نه، برگرد
								</button>
							</>
						) : (
							<>
								<p className="bd-sheet-title">عکس پروفایل</p>
								<button type="button" role="menuitem" className="bd-sheet-item" autoFocus onClick={() => {
										step("avatars_open");
										setMenu(false);
										setAvatars(true);
									}}>
									<Icon name="user-round" /> انتخاب آواتار
								</button>
								<button type="button" role="menuitem" className="bd-sheet-item" onClick={() => {
										step("pick_open", { via: "gallery", input: !!gallery.current });
										picking.current = { via: "gallery", at: Date.now() };
										gallery.current?.click();
										setMenu(false);
									}}>
									<Icon name="image" /> انتخاب از گالری
								</button>
								<button type="button" role="menuitem" className="bd-sheet-item" onClick={() => {
										step("pick_open", { via: "camera", input: !!camera.current });
										picking.current = { via: "camera", at: Date.now() };
										camera.current?.click();
										setMenu(false);
									}}>
									<Icon name="camera" /> گرفتن عکس
								</button>
								{hasPhoto ? (
									<button type="button" role="menuitem" className="bd-sheet-item bd-sheet-danger" onClick={() => setConfirmRemove(true)}>
										<Icon name="trash-2" /> حذف عکس
									</button>
								) : null}
							</>
						)}
						<button type="button" role="menuitem" className="bd-sheet-item bd-sheet-cancel" onClick={() => setMenu(false)}>
							انصراف
						</button>
					</div>
				</div>
			) : null}
			{avatars ? (
				<AvatarGrid
					current={hasPhoto ? undefined : avatar}
					gender={gender}
					onClose={() => setAvatars(false)}
					onPicked={(url) => {
						step("avatar_picked");
						if (url) setUser({ image_url: url });
						setPreview(null);
						setAvatars(false);
					}}
				/>
			) : null}
			{photo ? (
				<AvatarEditor
					photo={photo}
					onCancel={() => {
						step("editor_cancel");
						setPhoto(null);
					}}
					onProblem={(message, error) => step("editor_failed", { shown: message, ...errorInfo(error) }, "error")}
					onDone={(picture) => {
						step("editor_done", { size: picture.size, type: picture.type });
						setPhoto(null);
						send(picture);
					}}
				/>
			) : null}
		</>
	);
}

export default function Profile() {
	// «حالت برنامه» appears once Game Master is open to this account (Bordino opens it gradually).
	const gmOpen = !!useGmProfile().data?.result?.profile?.available;
	const { profile, isLoading, error, refetch } = useProfileSync();
	const [leaving, setLeaving] = useState(false);
	return (
		<AppShell nav="profile" title="پروفایل">
			{!profile ? (
				<LoadState loading={isLoading} error={error} onRetry={refetch} />
			) : (
				<div className="rt-profile-hero">
					<AvatarPicker image={profile.image_url} hasPhoto={profile.has_photo ?? !!profile.image_url} avatar={profile.avatar} gender={profile.gender} />
					<div>
						<h2>{profile.username || "کاربر بردینو"}</h2>
						<p dir="ltr" className="bd-phone">
							0{profile.phone_number}
						</p>
					</div>
					<Link className="bd-secondary" href={R.personal}>
						ویرایش اطلاعات
					</Link>
				</div>
			)}
			<div className="rt-two">
				<section className="bd-panel rt-panel">
					<h3>حساب کاربری</h3>
					<ProfileRow href={R.personal} icon="user-round" title="اطلاعات شخصی" text="نام کاربری، تاریخ تولد و جنسیت" />
					<ProfileRow href={R.security} icon="shield-check" title="ورود و امنیت" text="روش ورود و خروج از حساب" />
				</section>
				<section className="bd-panel rt-panel">
					<h3>تنظیمات برنامه</h3>
					<ProfileRow href={R.notifications} icon="bell" title="مدیریت اعلانات" text="اعلان‌های برنامه" />
					<ProfileRow href={R.appearance} icon="moon" title="ظاهر برنامه" text="طرح، روشن یا تیره" />
					{gmOpen ? <ProfileRow href={R.appMode} icon="sparkles" title="حالت برنامه" text="بازیکن یا گیم مستر (ساخت بازی)" /> : null}
				</section>
				<section className="bd-panel rt-panel">
					<h3>سکه‌ها و جوایز</h3>
					<ProfileRow href={R.prizes} icon="gift" title="تاریخچهٔ جوایز" text="جایزه‌های گردونه و قرعه‌کشی" />
					<ProfileRow href={R.achievements} icon="medal" title="دستاوردها" text="روزهای همراهی و مسیر پیشرفت" />
				</section>
				<section className="bd-panel rt-panel">
					<h3>راهنما</h3>
					<ProfileRow href={R.rules} icon="file-text" title="شرایط و قوانین" text="قوانین استفاده از بردینو" />
					<ProfileRow href={`${R.lotteryGuide}?from=profile`} icon="ticket" title="راهنمای قرعه‌کشی" text="مراحل و جایزهٔ هر بلیت" />
					<button
						className="bd-text-btn"
						type="button"
						disabled={leaving}
						onClick={() => {
							setLeaving(true);
							signOut();
						}}
					>
						{leaving ? "در حال خروج…" : "خروج از حساب"}
					</button>
				</section>
			</div>
		</AppShell>
	);
}
