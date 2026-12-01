import { avatarsFor, FEMALE_AVATARS, MALE_AVATARS } from "./avatars";

describe("avatarsFor", () => {
	it("offers all 100, the player's own gender first", () => {
		expect(avatarsFor("M")).toEqual([...MALE_AVATARS, ...FEMALE_AVATARS]);
		expect(avatarsFor("F")).toEqual([...FEMALE_AVATARS, ...MALE_AVATARS]);
		expect(avatarsFor(null)).toHaveLength(100);
		expect(new Set(avatarsFor("M")).size).toBe(100);
		expect(MALE_AVATARS[0]).toBe("male_001");
		expect(FEMALE_AVATARS[49]).toBe("female_050");
	});
});
