/**
 * The 100 stylized profile avatars (2026-12-01; public/bd/avatars): 50 female, 50 male. The server
 * (apps/users/avatars.py, the same names) draws one per player for their gender until they pick one;
 * an uploaded photo always comes first.
 */
const PER_GENDER = 50;
const n = (i: number) => String(i + 1).padStart(3, "0");
export const FEMALE_AVATARS = Array.from({ length: PER_GENDER }, (_, i) => `female_${n(i)}`);
export const MALE_AVATARS = Array.from({ length: PER_GENDER }, (_, i) => `male_${n(i)}`);

/** The avatars offered to a player: their gender's 50, or all 100 while the gender is not set. */
export const avatarsFor = (gender?: string | null) => (gender === "F" ? FEMALE_AVATARS : gender === "M" ? MALE_AVATARS : [...FEMALE_AVATARS, ...MALE_AVATARS]);

export const avatarSrc = (key: string) => `/bd/avatars/${key}.webp`;
