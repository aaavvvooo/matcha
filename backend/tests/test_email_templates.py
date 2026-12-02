from pathlib import Path

from application.clients.email_client import build_template_env, render_template

TEMPLATE_DIR = Path(__file__).parent.parent / "application" / "templates"
HOME = "https://matcha.example"
LINK = "https://matcha.example/verify-email?token=abc&x=1"


def _render(name: str, **kwargs) -> str:
    return render_template(build_template_env(TEMPLATE_DIR), name, home_url=HOME, asset_url=HOME, **kwargs)


def test_signup_verification_has_button_fallback_link_and_expiry():
    html = _render("verification_email.html", username="ana", verification_url=LINK, email_change=False)

    assert "Confirm your email" in html
    assert 'href="https://matcha.example/verify-email?token=abc&amp;x=1"' in html
    assert html.count("verify-email?token=abc") == 3  # button href, fallback href, fallback text
    assert "expires in 24 hours" in html
    assert "no account is activated" in html


def test_email_change_variant_uses_its_own_copy():
    html = _render("verification_email.html", username="ana", verification_url=LINK, email_change=True)

    assert "Confirm your new email" in html
    assert "your current one" in html
    assert "no account is activated" not in html


def test_password_reset_shows_expiry_and_name_default():
    html = _render("password_reset_email.html", url=LINK, user_name="", expires_in="60 minutes")

    assert "Reset your password" in html
    assert "Hi there," in html
    assert "expires in 60 minutes" in html


def test_username_is_escaped():
    html = _render(
        "verification_email.html",
        username="<script>alert(1)</script>",
        verification_url=LINK,
        email_change=False,
    )

    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_no_invented_contact_or_violet_left():
    for name in ("verification_email.html", "password_reset_email.html"):
        html = _render(name, username="a", user_name="a", verification_url=LINK, url=LINK)
        assert "support@" not in html
        assert "#4f46e5" not in html and "#7c3aed" not in html


def test_header_shows_mascot_from_asset_url():
    html = _render("verification_email.html", username="a", verification_url=LINK, email_change=False)

    assert '<img src="https://matcha.example/email/matcha-cup.png"' in html
