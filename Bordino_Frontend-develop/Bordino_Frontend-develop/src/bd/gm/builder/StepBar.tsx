"use client";

import Icon from "../../Icon";
import { fa } from "../../format";
import { type BuilderStep, STEPS } from "./flow";

/** The four steps of a personal game, the current one marked; a done or open step can be gone back to.
 * «انتخاب تجربه» is done once the game exists (choosing another experience makes a separate draft). */
export default function StepBar({
	current,
	reachable,
	onGo,
	chooseHref,
}: {
	current: BuilderStep;
	/** The steps that may be opened now. */
	reachable: BuilderStep[];
	onGo?: (step: BuilderStep) => void;
	/** Where «انتخاب تجربه» leads (another template: a separate draft). */
	chooseHref?: string;
}) {
	const at = STEPS.findIndex((s) => s.key === current);
	return (
		<nav className="gmb-steps" aria-label="مراحل ساخت چالش">
			<ol>
				{STEPS.map((s, i) => {
					const state = i < at ? "done" : i === at ? "current" : "next";
					const open = s.key !== current && reachable.includes(s.key);
					const inner = (
						<>
							<span className="gmb-step-num" aria-hidden="true">
								{state === "done" ? <Icon name="check" /> : fa(i + 1)}
							</span>
							<span className="gmb-step-label">
								<span className="gmb-sr">مرحلهٔ {fa(i + 1)} از {fa(STEPS.length)}: </span>
								{s.label}
								{state === "done" ? <span className="gmb-sr"> (انجام شده)</span> : null}
							</span>
						</>
					);
					return (
						<li key={s.key} data-state={state} aria-current={state === "current" ? "step" : undefined}>
							{open && s.key === "choose" && chooseHref ? (
								<a href={chooseHref} className="gmb-step">
									{inner}
								</a>
							) : open && onGo ? (
								<button type="button" className="gmb-step" onClick={() => onGo(s.key)}>
									{inner}
								</button>
							) : (
								<span className="gmb-step">{inner}</span>
							)}
						</li>
					);
				})}
			</ol>
		</nav>
	);
}
