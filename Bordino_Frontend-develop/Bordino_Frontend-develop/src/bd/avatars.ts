/**
 * The 100 stylized profile avatars (2026-12-01; public/bd/avatars): 50 female, 50 male. The server
 * (apps/users/avatars.py, the same names) draws one per player for their gender until they pick one;
 * an uploaded photo always comes first.
 */
const PER_GENDER = 50;
const n = (i: number) => String(i + 1).padStart(3, "0");
export const FEMALE_AVATARS = Array.from({ length: PER_GENDER }, (_, i) => `female_${n(i)}`);
export const MALE_AVATARS = Array.from({ length: PER_GENDER }, (_, i) => `male_${n(i)}`);

/** The avatars offered to a player: all 100, their own gender's 50 first (2026-12-01, the owner):
 * a man sees the men's then the women's, a woman the women's then the men's (no gender: women's first). */
export const avatarsFor = (gender?: string | null) => (gender === "M" ? [...MALE_AVATARS, ...FEMALE_AVATARS] : [...FEMALE_AVATARS, ...MALE_AVATARS]);

export const avatarSrc = (key: string) => `/bd/avatars/${key}.webp`;
