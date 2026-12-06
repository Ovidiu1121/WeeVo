"""Phone number normalisation (brief §16.1): "0722 123 456" and "+40 722 123 456" are the same account."""

import re

PHONE_RE = re.compile(r"^\+[1-9]\d{7,14}$")
_SEPARATORS = re.compile(r"[\s\-.()]")


def normalize_phone(raw: str) -> str | None:
    """The E.164-style number ("+40722123456"), or None when it isn't a plausible phone number.

    Spaces, dashes, dots and parentheses are removed; a leading 00 becomes +; a leading single 0
    (Romanian national format) becomes +40."""
    text = _SEPARATORS.sub("", raw.strip())
    if text.startswith("00"):
        text = "+" + text[2:]
    elif text.startswith("0"):
        text = "+40" + text[1:]
    return text if PHONE_RE.fullmatch(text) else None
