import type { ComponentType } from "react";

import type { KindProps } from "./common";
import { Scrapbook } from "./scrapbook";
import { Story } from "./story";
import { VoiceNote } from "./voicenote";
import { Wheel } from "./wheel";

import "./kinds.css";

/** The card types that are a whole experience (2026-12-13), by template id (the server's KINDS). */
export const KINDS: Record<string, ComponentType<KindProps>> = {
	voicenote: VoiceNote,
	wheel: Wheel,
	story: Story,
	scrapbook: Scrapbook,
};

export { SAMPLE_PHOTOS } from "./common";
export type { KindProps } from "./common";
