import type { ComponentType } from "react";

import type { OpeningProps } from "./kit";
import { BloomOpening, DogOpening, HeartOpening } from "./living";
import { CakeOpening, CameraOpening, GiftOpening, RoseCakeOpening, SlotOpening, SurpriseOpening } from "./things";
import { MistletoeOpening, PenguinsOpening, SnowGlobeOpening, SnowmanOpening, WakeupOpening } from "./winter";

import "./openings.css";

/**
 * The openings drawn here (2026-12-12, the kinds of joygram.io's classic-card openings, in our own
 * pictures, words and sounds). The older ones (envelope, cassette, scratch, yalda) stay in CardPlayer.
 */
export const OPENINGS: Record<string, ComponentType<OpeningProps>> = {
	gift: GiftOpening,
	cake: CakeOpening,
	heart: HeartOpening,
	mistletoe: MistletoeOpening,
	snowglobe: SnowGlobeOpening,
	snowman: SnowmanOpening,
	rosecake: RoseCakeOpening,
	camera: CameraOpening,
	wakeup: WakeupOpening,
	penguins: PenguinsOpening,
	dog: DogOpening,
	surprise: SurpriseOpening,
	slot: SlotOpening,
	bloom: BloomOpening,
};

/** What the receiver does to open it (the picker's demo line). */
export const HOW: Record<string, string> = {
	gift: "سه بار روی جعبه بزن",
	cake: "شمع‌ها رو فوت کن",
	heart: "قلب رو لمس کن",
	mistletoe: "دارواش رو بکش بالای سرشون",
	snowglobe: "برفش رو بچرخون",
	snowman: "گلوله برفی رو بزن",
	rosecake: "روی کیک بزن",
	camera: "بزن تا عکس بگیره",
	wakeup: "چند بار بزن تا بیدار شه",
	penguins: "پرده رو کنار بزن",
	dog: "قلقلکش بده",
	surprise: "جعبه رو باز کن",
	slot: "دسته رو بکش",
	bloom: "بزن تا شکوفه بده",
};
