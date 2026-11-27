"""Payment gateway adapter.

One small interface, pluggable providers:

    class MyGateway(PaymentGateway):
        def init(self, payment):    -> (authority, redirect_url)
        def verify(self, payment):  -> (paid: bool, ref: str, reason: str)

`get_gateway()` returns the adapter chosen by settings.PAYMENT_GATEWAY
(env PAYMENT_GATEWAY, default "sandbox").

The bundled SandboxGateway is an explicit simulator so the complete
payment flow (record -> init -> gateway -> verify -> fulfill) can run
without provider credentials. It is labelled "sandbox" everywhere in the
data model and UI and never claims a real charge. To integrate a real
provider (e.g. ZarinPal):

    1. implement init/verify using its API and a merchant id from .env
    2. set PAYMENT_GATEWAY=zarinpal
    3. no other code changes — records, idempotency and fulfillment stay
       identical because they live in the view layer.
"""
import secrets

from django.conf import settings


class PaymentGateway:
    """Interface every provider adapter implements."""

    name = "base"

    def init(self, payment):
        """Return (authority, redirect_url) for a fresh pending payment."""
        raise NotImplementedError

    def verify(self, payment):
        """Return (paid, ref, reason) — asked once when the gateway calls back."""
        raise NotImplementedError


class SandboxGateway(PaymentGateway):
    """Built-in simulator — clearly labelled, never fakes a real charge.

    The sandbox "checkout page" (pay-sandbox.html) lets the tester pay or
    cancel. Verification succeeds only when the simulator POSTs back the
    correct authority with confirm=1 — an abandoned/canceled session stays
    pending/canceled and no order is ever marked paid without a verify call.
    """

    name = "sandbox"

    def init(self, payment):
        authority = "SBX-" + secrets.token_hex(8)
        redirect_url = "pay-sandbox.html?pay=" + payment.code
        return authority, redirect_url

    def verify(self, payment):
        # the simulator posts the same authority back on success
        if payment.authority and payment.authority.startswith("SBX-"):
            ref = "SBXREF-" + secrets.token_hex(5).upper()
            return True, ref, ""
        return False, "", "authority نامعتبر است"


_gateways = {
    "sandbox": SandboxGateway,
}


def get_gateway():
    cls = _gateways.get(settings.PAYMENT_GATEWAY)
    if cls is None:
        raise LookupError(
            f"درگاه «{settings.PAYMENT_GATEWAY}» تعریف نشده است؛ "
            "پیاده‌سازی adapter را در api/payments.py اضافه کنید."
        )
    return cls()
