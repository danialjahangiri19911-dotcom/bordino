import type { ResponseApiData } from "@/libs/http/interfaces";

export const RegistrationStepEnum = {
	ProfileSetup: 1,
	DailyUsageTime: 2,
	UsageGoal: 3,
	InterestSelection: 4,
};

export type RegistrationStepName = keyof typeof RegistrationStepEnum;

interface CustomerProfileResponse {
	id: string;
	username: string;
	gender: "F" | "M";
	birthdate: string;
	registration_step: string;
	consecutive_active_days: number;
	max_consecutive_days: number;
	last_active_date: string | null;
	daily_usage_minutes: number | null;
	signup_reasons: string[];
	favorite_categories: string[];
	phone_number: string;
	/** The photo, or else the avatar: always a picture (2026-12-01). */
	image_url: string;
	/** An uploaded photo (not an avatar). */
	has_photo?: boolean;
	/** The player's avatar (bd/avatars.ts), picked or drawn for their gender. */
	avatar?: string;
	avatar_chosen?: boolean;
	referral_code?: string;
	referral_count?: number;
	/** Every ticket ever held, all lotteries (achievement badges). */
	tickets_total?: number;
}

export type CustomerProfileApiData = ResponseApiData<CustomerProfileResponse>;
