"""Licence choices of media assets (#153); shared by the model and the credits API."""

from __future__ import annotations

from typing import Final

OWN: Final = "own"
OTHER: Final = "other"

# Licence choices: (value, label, licence URL). The URL of "other" is entered by hand.
LICENSES: Final = (
    (OWN, "Own image", ""),
    ("cc0", "CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"),
    ("cc-by-3.0", "CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"),
    ("cc-by-4.0", "CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    ("cc-by-sa-3.0", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/"),
    ("cc-by-sa-4.0", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"),
    ("pd", "Public domain", ""),
    (OTHER, "Other", ""),
)
LICENSE_CHOICES: Final = [(value, label) for value, label, _ in LICENSES]
LICENSE_LABEL: Final = {value: label for value, label, _ in LICENSES}
LICENSE_URL: Final = {value: url for value, _, url in LICENSES}


def credit_errors(
    license: str, author: str, source_url: str, license_name: str, license_url: str
) -> dict[str, str]:
    """Return field errors of a credit; empty when it is complete.

    Args:
        license: Licence value from :data:`LICENSES`.
        author: Author or rights holder.
        source_url: Page the image comes from.
        license_name: Name of an ``other`` licence.
        license_url: URL of an ``other`` licence.

    Returns:
        ``{field: message}``; own images need nothing, all others need author and
        source, ``other`` also name and URL of the licence.
    """
    errors: dict[str, str] = {}
    if license == OWN:
        return errors
    if not author.strip():
        errors["credit_author"] = "Author is required for a third-party image."
    if not source_url.strip():
        errors["credit_source_url"] = "Source URL is required for a third-party image."
    if license == OTHER:
        if not license_name.strip():
            errors["license_name"] = "Licence name is required for 'other'."
        if not license_url.strip():
            errors["license_url"] = "Licence URL is required for 'other'."
    return errors
