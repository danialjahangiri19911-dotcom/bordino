"use client";

import { useMemo, useState } from "react";

import type { Definition, Stage } from "../api";
import Envelopes, { type EnvStep } from "./Envelopes";
import { type MysteryDetail, SHARED_ANSWERS_NOTE, checkinMystery, sharesNextAnswer, startMystery } from "../../missions/mystery";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";

/** «منم یکی بسازم»: the template's page, where a fresh copy of the public sample starts (never the
 * sender's own notes: the copy is made on the server from the template). */
export const remixHref = (template: string | undefined | null) => (template ? `/pwa/gm/new?template=${encodeURIComponent(template)}` : null);

/** What a stage's envelope says for this pick — the server's own rule (missions/mystery.revealed). */
export function openStage(stage: Stage, choice: string) {
	const r = stage.reveal;
	const index = stage.options.indexOf(choice);
	const item = r?.mode === "each" ? r.items[index] : r;
	return { choice, echo: index >= 0 && !(r?.quiet ?? []).includes(index), head: item?.head ?? "", text: item?.text ?? "" };
}

/**
 * A sample or the editor's «از نگاه بازیکن ببین»: the same envelopes, played from the definition in
 * this browser. Nothing is created or recorded (it is the same content the server would show).
 */
export function LocalEnvelopes({ definition, banner, remix }: { definition: Definition; banner?: React.ReactNode; remix?: string | null }) {
	const [started, setStarted] = useState(false);
	const [picks, setPicks] = useState<Record<string, string>>({});
	const [read, setRead] = useState<Record<string, boolean>>({});
	const steps: EnvStep[] = useMemo(
		() =>
			definition.stages.map((s) =>
				s.type === "reveal"
					? {
							id: s.id,
							kind: "reveal" as const,
							title: s.title,
							question: s.question,
							options: s.options,
							text: s.text,
							continueLabel: s.continue ?? "",
							opened: picks[s.id] !== undefined ? openStage(s, picks[s.id]) : null,
							done: picks[s.id] !== undefined,
						}
					: { id: s.id, kind: "note" as const, title: s.title, question: "", options: [], text: s.text, continueLabel: s.continue ?? "", opened: null, done: !!read[s.id] },
			),
		[definition, picks, read],
	);
	const finished = steps.length > 0 && steps.every((s) => s.done);
	return (
		<Envelopes
			title={definition.title}
			story={definition.story}
			startLabel={definition.presentation?.start ?? ""}
			started={started}
			finished={finished}
			steps={steps}
			onStart={() => setStarted(true)}
			onPick={(step, option) => setPicks((p) => ({ ...p, [step.id]: option }))}
			onFinish={(step) => setRead((r) => ({ ...r, [step.id]: true }))}
			remixHref={remix === undefined ? remixHref(definition.presentation?.remix) : remix}
			banner={banner}
		/>
	);
}

/** A real game (an invitation, or the game's page): each pick recorded by the server, which answers
 * with the sender's envelope for it. */
export function EnvelopeMystery({ mystery, onChange }: { mystery: MysteryDetail; onChange: (m: MysteryDetail) => void }) {
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	// An invitation starts the game on the server as it opens; the opening message still comes first
	// (until an envelope has been opened, it is shown again on every visit).
	const progressed = mystery.step_list.some((s) => s.state === "done");
	const [introSeen, setIntroSeen] = useState(false);
	const run = async (work: () => Promise<MysteryDetail>) => {
		setBusy(true);
		setProblem(null);
		try {
			onChange(await work());
			void queryClient.invalidateQueries();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};
	const steps: EnvStep[] = mystery.step_list.map((s) => {
		const base = { id: s.id, title: "", question: "", options: [] as string[], text: "", continueLabel: "", opened: null, done: s.state === "done" };
		if (s.state === "locked") return { ...base, kind: "reveal" as const };
		const [title, ...rest] = s.clue.split("\n\n");
		const label = s.continue_label ?? "";
		if (s.state === "done") {
			if (s.proof === "reveal" && s.reveal) {
				return { ...base, kind: "reveal" as const, title, question: s.question ?? "", options: s.options ?? [], continueLabel: label, opened: s.reveal };
			}
			return { ...base, kind: "note" as const, title, text: rest.join("\n\n"), continueLabel: label };
		}
		if (s.proof === "reveal")
			return { ...base, kind: "reveal" as const, title, question: s.question, options: s.options ?? [], continueLabel: label, sharedNote: sharesNextAnswer(mystery, s) ? SHARED_ANSWERS_NOTE : null };
		return { ...base, kind: "note" as const, title, text: rest.join("\n\n"), continueLabel: label };
	});
	return (
		<Envelopes
			key={mystery.run && (progressed || introSeen) ? "playing" : "ready"}
			title={mystery.title}
			story={mystery.story}
			startLabel={mystery.presentation?.start ?? ""}
			started={!!mystery.run && (progressed || introSeen)}
			finished={mystery.run?.status === "completed"}
			steps={steps}
			busy={busy}
			problem={problem}
			onStart={() => {
				setIntroSeen(true);
				if (!mystery.run) void run(async () => (await startMystery(mystery.id)).mystery);
			}}
			onPick={(step, option) => run(async () => (await checkinMystery(mystery.id, step.id, { answer: option })).mystery)}
			onFinish={(step) => run(async () => (await checkinMystery(mystery.id, step.id, {})).mystery)}
			remixHref={remixHref(mystery.presentation?.remix)}
		/>
	);
}
