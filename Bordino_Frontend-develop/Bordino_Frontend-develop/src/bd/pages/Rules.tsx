"use client";

import Link from "next/link";

import { CASH_WALLET_VISIBLE } from "../features";
import { AppShell, Notice, Panel, R } from "../ui";

import useAuthStore from "@/libs/stores/authStore";
import { GuideSteps, PrizeTable } from "./Guide";

/**
 * «شرایط و قوانین». Only what the app really does is stated here; the operator's official terms
 * text has not been supplied yet, and the page says so instead of showing placeholder legal text.
 */
export default function Rules() {
	// The prize table comes from the lottery API, which needs a session: guests read the steps only.
	const { isLoggedIn } = useAuthStore();
	return (
		<AppShell nav="profile" title="شرایط و قوانین" allowGuest>
			<Panel title="شرایط استفاده از بردینو">
				<Notice tone="info">متن رسمی و کامل شرایط استفاده به‌زودی در همین صفحه منتشر می‌شود. آنچه در ادامه آمده، نحوهٔ کار بخش‌های فعلی برنامه است.</Notice>
				<div className="rt-document">
					<details open>
						<summary>حساب کاربری و ورود</summary>
						<p>ورود و ثبت‌نام فقط با شمارهٔ موبایل و کد یک‌بارمصرف پیامکی انجام می‌شود. هر شماره یک حساب دارد.</p>
					</details>
					<details>
						<summary>سکه‌ها و کیف‌پول</summary>
						<p>
							سکه در کیف جمع می‌شود و برای بلیت قرعه‌کشی، گردونه و بازی‌ها خرج می‌شود؛ هر سکه برابر یک تومان است و از «خرید سکه» هم
							می‌شود خرید.{" "}
							{CASH_WALLET_VISIBLE
								? "جایزه‌های نقدی به کیف نقدی (تومان) می‌روند و فقط به حساب بانکیِ تأییدشده قابل برداشت‌اند."
								: "جایزه‌های قرعه‌کشی و گردونه هم به‌صورت سکه به کیف تو اضافه می‌شوند."}
						</p>
					</details>
					<details>
						<summary>قرعه‌کشی و جوایز</summary>
						<GuideSteps />
						{isLoggedIn ? <PrizeTable /> : null}
					</details>
					<details>
						<summary>بازی‌ها</summary>
						<p>نتیجهٔ بازی‌های سکه‌ای (انفجار، مرغ فراری و گردونه) را سرور تعیین می‌کند؛ قوانین و ضرایب هر بازی با دکمهٔ اطلاعات در صفحهٔ همان بازی دیده می‌شود.</p>
					</details>
				</div>
				<p>
					<Link href={R.privacy}>حریم خصوصی</Link>
				</p>
			</Panel>
		</AppShell>
	);
}
