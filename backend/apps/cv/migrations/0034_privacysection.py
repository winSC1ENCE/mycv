"""Privacy sections (#176, U3 contract item 8), seeded from the radio texts."""

from typing import Any

from django.db import migrations, models

# Frozen copy of frontend/src/radio/locales/privacy.{en,de}.json (2026-12-18).
# The imprint stays dynamic and is not stored. Tuples: key, title, title_de, body, body_de.
SECTIONS: list[tuple[str, str, str, str, str]] = [
    (
        "overview",
        "In short",
        "Kurzfassung",
        "This site uses no cookies and no analytics or tracking services. No data is passed to third parties for advertising.",
        "Diese Seite verwendet keine Cookies und keine Analyse- oder Tracking-Dienste. Es werden keine Daten an Dritte zu Werbezwecken weitergegeben.",
    ),
    (
        "key",
        "Access key",
        "Zugangsschlüssel",
        "If you receive a link with an access key, you see additional content. The key is kept in your browser's local storage (localStorage) so you do not have to enter it again, and it is removed from the address bar. It is not stored in cookies. You can clear local storage at any time in your browser settings.",
        "Wer einen Link mit Zugangsschlüssel erhält, sieht zusätzliche Inhalte. Der Schlüssel wird im lokalen Speicher (localStorage) deines Browsers abgelegt, damit du ihn nicht erneut eingeben musst, und aus der Adresszeile entfernt. Er wird nicht in Cookies gespeichert. Der lokale Speicher kann jederzeit in den Browsereinstellungen gelöscht werden.",
    ),
    (
        "logs",
        "Server logs",
        "Server-Logs",
        "For technical reasons the own server keeps access logs when you visit (for example IP address, time, requested address, status code). They serve secure operation and troubleshooting and are deleted after a short time.",
        "Beim Aufruf speichert der eigene Server technisch bedingt Zugriffs-Logs (zum Beispiel IP-Adresse, Zeitpunkt, aufgerufene Adresse, Statuscode). Sie dienen dem sicheren Betrieb und der Fehlersuche und werden nach kurzer Zeit gelöscht.",
    ),
    (
        "hosting",
        "Hosting",
        "Hosting",
        "The site runs on an own server at Hetzner Online GmbH in Germany.",
        "Die Seite wird auf einem eigenen Server bei der Hetzner Online GmbH in Deutschland betrieben.",
    ),
    (
        "links",
        "External links",
        "Externe Links",
        "Links to other sites (for example GitHub, LinkedIn or image sources) open in a new tab. Their operators are responsible for their content and data processing. Viewing this site loads no content from third-party servers.",
        "Links zu anderen Seiten (zum Beispiel GitHub, LinkedIn oder Bildquellen) öffnen sich in einem neuen Tab. Für deren Inhalte und Datenbearbeitung sind die jeweiligen Betreiber verantwortlich. Beim Anzeigen dieser Seite werden keine Inhalte von fremden Servern geladen.",
    ),
    (
        "credits",
        "Image credits",
        "Bildnachweise",
        "Photos and graphics are my own unless stated otherwise. Third-party images under free licences are credited at the image and in the list below with author, source and licence.",
        "Fotos und Grafiken stammen von mir, sofern nicht anders angegeben. Fremde Bilder unter freien Lizenzen werden beim Bild und in der folgenden Liste mit Urheber, Quelle und Lizenz genannt.",
    ),
    (
        "contact",
        "Contact",
        "Kontakt",
        "Questions about privacy, access or deletion: see the imprint at the end of this page.",
        "Fragen zum Datenschutz, Auskunft oder Löschung: siehe Impressum am Ende dieser Seite.",
    ),
    (
        "legal",
        "Legal basis",
        "Rechtsgrundlage",
        "Processing follows the Swiss Federal Act on Data Protection (FADP/DSG), as far as needed to run the site and present the CV (good faith, proportionality).",
        "Die Bearbeitung erfolgt nach dem Schweizer Datenschutzgesetz (DSG), soweit zum Betrieb der Seite und zur Darstellung des Lebenslaufs erforderlich (Treu und Glauben, Verhältnismässigkeit).",
    ),
]


def seed_sections(apps: Any, schema_editor: Any) -> None:
    """Create the sections that do not exist yet (idempotent)."""
    section_model = apps.get_model("cv", "PrivacySection")
    for position, (key, title, title_de, body, body_de) in enumerate(SECTIONS):
        section_model.objects.get_or_create(
            key=key,
            defaults={
                "title": title,
                "title_de": title_de,
                "body": body,
                "body_de": body_de,
                "order": position,
            },
        )


class Migration(migrations.Migration):

    dependencies = [
        ("cv", "0033_chapter_visibility_only"),
    ]

    operations = [
        migrations.CreateModel(
            name="PrivacySection",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("key", models.SlugField(max_length=40, unique=True)),
                ("title", models.CharField(help_text="English title.", max_length=120)),
                ("title_de", models.CharField(blank=True, max_length=120)),
                ("body", models.TextField(blank=True, max_length=4000)),
                ("body_de", models.TextField(blank=True, max_length=4000)),
                ("order", models.PositiveIntegerField(db_index=True, default=0)),
                ("is_visible", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["order", "id"]},
        ),
        migrations.RunPython(seed_sections, migrations.RunPython.noop),
    ]
