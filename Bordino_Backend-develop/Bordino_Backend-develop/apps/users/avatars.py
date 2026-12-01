"""The 100 stylized profile avatars (2026-12-01): 50 female, 50 male, served by the app at
/bd/avatars/<key>.webp. Every player has one: the one they picked (Customer.avatar), or else a random
one from their gender's set (all 100 while the gender is not set) — random per player but stable,
from their id, so nothing has to be stored and it follows a later gender choice. An uploaded photo
always comes first; the avatar is what shows without one."""

import hashlib

PER_GENDER = 50
FEMALE = tuple(f"female_{i:03d}" for i in range(1, PER_GENDER + 1))
MALE = tuple(f"male_{i:03d}" for i in range(1, PER_GENDER + 1))
ALL = FEMALE + MALE


def pool(gender: str | None) -> tuple[str, ...]:
    """The avatars offered to (and drawn for) a player of this gender ("F" / "M" / unset)."""
    return FEMALE if gender == "F" else MALE if gender == "M" else ALL


def avatar_for(customer) -> str:
    chosen = getattr(customer, "avatar", "") or ""
    if chosen in ALL:
        return chosen
    choices = pool(getattr(customer, "gender", None))
    n = int(hashlib.sha256(f"bordino-avatar:{customer.pk}".encode()).hexdigest(), 16)
    return choices[n % len(choices)]


def avatar_path(key: str) -> str:
    return f"/bd/avatars/{key}.webp"


def has_photo(customer) -> bool:
    image = getattr(customer, "image", None)
    return bool(image is not None and getattr(image, "file", None))


def picture_url(customer, request=None) -> str:
    """What to show for this player: their photo, else their avatar (absolute when there is a request)."""
    url = None
    if has_photo(customer):
        try:
            url = customer.image.file.url
        except ValueError:
            url = None
    if not url:
        url = avatar_path(avatar_for(customer))
    return request.build_absolute_uri(url) if request else url
