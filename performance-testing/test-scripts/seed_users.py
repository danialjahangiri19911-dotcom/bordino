# Seeds N synthetic players in the ISOLATED perf stack (never production): a user, its customer and
# wallet (as registration does), coins for the game endpoints, and a 6-hour access token for k6.
# Run: docker compose -f env/compose.perf.yaml exec -T web python manage.py shell < test-scripts/seed_users.py
import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import RefreshToken

from apps.user_management.services.user.registration import UserRegistrationService
from apps.wallet.models import TokenWalletAccount

import os
N = int(os.environ.get("N", "1000"))
User = get_user_model()
svc = UserRegistrationService()
tokens = []
for i in range(N):
    phone = f"9129{i:06d}"
    user = User.objects.filter(phone_number=phone).first()
    if not user:
        user = User.objects.create_user(phone_number=phone)
        svc._create_customer_for_user(user)  # pylint: disable=protected-access
        svc._create_wallet_for_user(user)  # pylint: disable=protected-access
    TokenWalletAccount.objects.filter(wallet__owner=user).update(amount=1_000_000)
    access = RefreshToken.for_user(user).access_token
    access.set_exp(lifetime=timedelta(hours=6))
    tokens.append(str(access))
print("TOKENS=" + json.dumps(tokens))
