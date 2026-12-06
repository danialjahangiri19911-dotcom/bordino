"""«بردینو ادمین»: the words of «پانتومیم» and «دُور» (2026-12-06, the owner): each game's settings, its
topics and its cards — edit, move to another topic, change difficulty, switch on/off, add one or many,
delete. The same rows the games read (no cache: a change is in the next game). The settings role;
every change is in the audit log."""

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.dowr import models as dowr
from apps.ops.auth import audit, role_permission
from apps.ops.views_auth import err
from apps.pantomime import models as pantomime

SettingsRole = role_permission("settings")
PAGE = 50

GAMES = {
    "pantomime": {
        "label": "پانتومیم",
        "settings": pantomime.PantomimeSettings,
        "settings_fields": ("enabled", "min_turn_seconds", "max_turn_seconds", "min_challenge_seconds", "max_challenge_seconds", "max_rounds", "max_teams", "max_members"),
        "category": pantomime.PantomimeCategory,
        "category_fields": ("name", "slug", "icon", "weight", "order", "is_active"),
        "card": pantomime.PantomimeCard,
        "card_fields": ("text", "difficulty", "is_active"),
        "icons": list(pantomime.ICONS),
    },
    "dowr": {
        "label": "دُور",
        "settings": dowr.DowrSettings,
        "settings_fields": ("enabled", "bomb_allowed", "max_rounds", "max_seconds"),
        "category": dowr.DowrCategory,
        "category_fields": ("name", "slug", "icon", "order", "is_active"),
        "card": dowr.DowrCard,
        "card_fields": ("text", "difficulty", "forbidden", "is_active"),
        "icons": list(dowr.ICONS),
    },
}


def _game(key: str):
    return GAMES.get(key)


def _field_info(model, name: str) -> dict:
    f = model._meta.get_field(name)
    kind = "bool" if f.get_internal_type() == "BooleanField" else "number" if f.get_internal_type() in ("PositiveSmallIntegerField", "IntegerField", "DecimalField") else "text"
    info = {"name": name, "label": str(f.verbose_name), "help": str(f.help_text or ""), "type": kind}
    if f.choices:
        info.update(type="choice", choices=[[str(v), str(label)] for v, label in f.choices])
    if name == "max_rounds" and model is dowr.DowrSettings:
        info.update(type="choice", choices=[[str(n), str(n)] for n in dowr.ROUNDS])
    if name == "max_seconds" and model is dowr.DowrSettings:
        info.update(type="choice", choices=[[str(n), str(n)] for n in dowr.SECONDS])
    return info


def _value(obj, name):
    v = getattr(obj, name)
    return str(v) if v.__class__.__name__ == "Decimal" else v


def _category(c, cards=None) -> dict:
    out = {"id": str(c.pk), **{f: _value(c, f) for f in ("name", "slug", "icon", "order", "is_active")}}
    if hasattr(c, "weight"):
        out["weight"] = str(c.weight)
    if cards is not None:
        out["cards"] = cards
    return out


def _card(c) -> dict:
    out = {"id": str(c.pk), "category": str(c.category_id), "text": c.text, "difficulty": c.difficulty, "is_active": c.is_active}
    if hasattr(c, "forbidden"):
        out["forbidden"] = c.forbidden
    return out


def _errors(exc: ValidationError) -> str:
    if hasattr(exc, "message_dict"):
        return " ".join(f"{m}" for msgs in exc.message_dict.values() for m in msgs)
    return " ".join(exc.messages)


def _apply(obj, data: dict, fields) -> dict:
    """The fields sent (only those allowed), as the model takes them; what each was before."""
    before = {}
    for f in fields:
        if f not in data:
            continue
        before[f] = _value(obj, f)
        value = data[f]
        if f == "category":
            continue
        field = obj._meta.get_field(f)
        if field.get_internal_type() == "BooleanField":
            value = value in (True, "true", "1", 1)
        elif field.get_internal_type() in ("PositiveSmallIntegerField", "IntegerField"):
            try:
                value = int(str(value).strip())
            except (TypeError, ValueError) as exc:
                raise ValidationError({f: "عدد درست وارد کن."}) from exc
        elif isinstance(value, str):
            value = value.strip()
        setattr(obj, f, value)
    return before


class WordsView(APIView):
    """A game's settings (with how to edit them) and its topics with how many cards each has."""

    permission_classes = (SettingsRole,)

    def get(self, request, game):
        g = _game(game)
        if g is None:
            return err("این بازی پیدا نشد.", "not_found", 404)
        s = g["settings"].current()
        cats = g["category"].objects.annotate(n=Count("cards"), on=Count("cards", filter=Q(cards__is_active=True))).order_by("order", "name")
        return Response(
            {
                "game": game,
                "label": g["label"],
                "settings": {f: _value(s, f) for f in g["settings_fields"]},
                "settings_fields": [_field_info(g["settings"], f) for f in g["settings_fields"]],
                "categories": [_category(c, {"all": c.n, "active": c.on}) for c in cats],
                "category_fields": [_field_info(g["category"], f) for f in g["category_fields"]],
                "difficulties": [[str(v), str(label)] for v, label in g["card"].Difficulty.choices],
                "icons": g["icons"],
                "forbidden": "forbidden" in g["card_fields"],
            }
        )


class WordsSettingsView(APIView):
    permission_classes = (SettingsRole,)

    def put(self, request, game):
        g = _game(game)
        if g is None:
            return err("این بازی پیدا نشد.", "not_found", 404)
        data = request.data if isinstance(request.data, dict) else {}
        try:
            with transaction.atomic():
                s = g["settings"].current()
                before = _apply(s, data, g["settings_fields"])
                s.full_clean()
                s.save()
                audit(request, "words_settings", f"{game}_settings", str(s.pk), before=before, after={f: _value(s, f) for f in before})
        except ValidationError as exc:
            return err(_errors(exc), "invalid", 400)
        return Response({"settings": {f: _value(s, f) for f in g["settings_fields"]}})


class CategoriesView(APIView):
    permission_classes = (SettingsRole,)

    def post(self, request, game):
        g = _game(game)
        if g is None:
            return err("این بازی پیدا نشد.", "not_found", 404)
        data = request.data if isinstance(request.data, dict) else {}
        try:
            with transaction.atomic():
                c = g["category"]()
                _apply(c, data, g["category_fields"])
                c.full_clean()
                c.save()
                audit(request, "words_category_add", f"{game}_category", str(c.pk), name=c.name)
        except ValidationError as exc:
            return err(_errors(exc), "invalid", 400)
        return Response({"category": _category(c, {"all": 0, "active": 0})}, status=201)


class CategoryView(APIView):
    permission_classes = (SettingsRole,)

    def put(self, request, game, category_id):
        g = _game(game)
        c = g["category"].objects.filter(pk=category_id).first() if g else None
        if c is None:
            return err("این موضوع پیدا نشد.", "not_found", 404)
        data = request.data if isinstance(request.data, dict) else {}
        try:
            with transaction.atomic():
                before = _apply(c, data, g["category_fields"])
                c.full_clean()
                c.save()
                audit(request, "words_category_edit", f"{game}_category", str(c.pk), before=before)
        except ValidationError as exc:
            return err(_errors(exc), "invalid", 400)
        return Response({"category": _category(c)})

    def delete(self, request, game, category_id):
        g = _game(game)
        c = g["category"].objects.filter(pk=category_id).first() if g else None
        if c is None:
            return err("این موضوع پیدا نشد.", "not_found", 404)
        if c.cards.exists():
            return err("این موضوع هنوز کارت دارد؛ اول کارت‌هایش را به موضوع دیگری ببر یا پاک کن، یا موضوع را خاموش کن.", "has_cards", 409)
        with transaction.atomic():
            audit(request, "words_category_delete", f"{game}_category", str(c.pk), name=c.name)
            c.delete()
        return Response({"deleted": True})


class CardsView(APIView):
    """The cards: filtered (topic, difficulty, on/off, a search), a page at a time; and adding — one
    card, or many at once (one per line; for «دُور»: «کلمه | ممنوعه۱، ممنوعه۲، ممنوعه۳»)."""

    permission_classes = (SettingsRole,)

    def get(self, request, game):
        g = _game(game)
        if g is None:
            return err("این بازی پیدا نشد.", "not_found", 404)
        q = request.query_params
        qs = g["card"].objects.all()
        if q.get("category"):
            qs = qs.filter(category_id=q["category"])
        if q.get("difficulty"):
            qs = qs.filter(difficulty=q["difficulty"])
        if q.get("active") in ("1", "0"):
            qs = qs.filter(is_active=q["active"] == "1")
        if q.get("q"):
            qs = qs.filter(Q(text__icontains=q["q"].strip()) | (Q(forbidden__icontains=q["q"].strip()) if "forbidden" in g["card_fields"] else Q()))
        try:
            page = max(1, int(q.get("page") or 1))
        except ValueError:
            page = 1
        total = qs.count()
        rows = qs.order_by("category__order", "difficulty", "text")[(page - 1) * PAGE : page * PAGE]
        return Response({"cards": [_card(c) for c in rows], "total": total, "page": page, "pages": max(1, -(-total // PAGE))})

    def post(self, request, game):
        g = _game(game)
        if g is None:
            return err("این بازی پیدا نشد.", "not_found", 404)
        data = request.data if isinstance(request.data, dict) else {}
        category = g["category"].objects.filter(pk=data.get("category")).first()
        if category is None:
            return err("موضوع را انتخاب کن.", "invalid", 400)
        lines = [line.strip() for line in str(data.get("lines") or "").splitlines() if line.strip()]
        if not lines and data.get("text"):
            lines = [str(data["text"]).strip() + (f" | {data.get('forbidden', '')}" if "forbidden" in g["card_fields"] else "")]
        if not lines:
            return err("دست‌کم یک کارت بنویس.", "invalid", 400)
        if len(lines) > 500:
            return err("در هر بار حداکثر ۵۰۰ کارت.", "invalid", 400)
        added, problems = [], []
        for n, line in enumerate(lines, 1):
            text, _sep, rest = line.partition("|")
            card = g["card"](category=category, difficulty=data.get("difficulty") or 1, text=" ".join(text.split()), is_active=True)
            if "forbidden" in g["card_fields"]:
                card.forbidden = rest.strip()
            try:
                with transaction.atomic():
                    card.full_clean()
                    card.save()
                added.append(card)
            except (ValidationError, IntegrityError) as exc:
                why = _errors(exc) if isinstance(exc, ValidationError) else "تکراری است."
                problems.append(f"خط {n} («{text.strip()[:30]}»): {why}")
        if added:
            audit(request, "words_cards_add", f"{game}_category", str(category.pk), count=len(added), first=added[0].text)
        return Response({"added": [_card(c) for c in added], "problems": problems}, status=201 if added else 400)


class CardView(APIView):
    permission_classes = (SettingsRole,)

    def put(self, request, game, card_id):
        g = _game(game)
        c = g["card"].objects.filter(pk=card_id).first() if g else None
        if c is None:
            return err("این کارت پیدا نشد.", "not_found", 404)
        data = request.data if isinstance(request.data, dict) else {}
        try:
            with transaction.atomic():
                before = _apply(c, data, g["card_fields"])
                if data.get("category") and str(data["category"]) != str(c.category_id):
                    target = g["category"].objects.filter(pk=data["category"]).first()
                    if target is None:
                        raise ValidationError({"category": "این موضوع پیدا نشد."})
                    before["category"] = str(c.category_id)
                    c.category = target
                c.full_clean()
                c.save()
                audit(request, "words_card_edit", f"{game}_card", str(c.pk), before=before, text=c.text)
        except ValidationError as exc:
            return err(_errors(exc), "invalid", 400)
        except IntegrityError:
            return err("این کارت در آن موضوع از قبل هست.", "duplicate", 409)
        return Response({"card": _card(c)})

    def delete(self, request, game, card_id):
        g = _game(game)
        c = g["card"].objects.filter(pk=card_id).first() if g else None
        if c is None:
            return err("این کارت پیدا نشد.", "not_found", 404)
        with transaction.atomic():
            audit(request, "words_card_delete", f"{game}_card", str(c.pk), text=c.text, category=str(c.category_id))
            c.delete()
        return Response({"deleted": True})
