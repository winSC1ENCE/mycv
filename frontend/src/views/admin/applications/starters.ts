export type Lang = "de" | "en";

const README_EN = `# Application

{{badges}}

## Quick Start

1. Open: {{access_url}}
2. Explore experience, education & projects
3. Optional for **Kira**: activate 🐶 Dog Mode

## Access

Personal data, certificates and diplomas available until: \`{{expires_at}}\`

## Application Flow

\`\`\`mermaid
flowchart TD
    A[Open CV] --> B{Interested?}
    B -- Yes --> C[Invite to Interview]
    B -- No --> E[Try again later]
\`\`\`

---

\`License: MIT (Mischler IT)\``;

const README_DE = `# Bewerbung

{{badges}}

## Schnellstart

1. Oeffnen: {{access_url}}
2. Erfahrung, Ausbildung und Projekte ansehen
3. Optional fuer **Kira**: 🐶 Dog Mode aktivieren

## Zugang

Persoenliche Daten, Zertifikate und Diplome verfuegbar bis: \`{{expires_at}}\`

## Ablauf

\`\`\`mermaid
flowchart TD
    A[CV oeffnen] --> B{Interesse?}
    B -- Ja --> C[Zum Gespraech einladen]
    B -- Nein --> E[Spaeter erneut versuchen]
\`\`\`

---

\`License: MIT (Mischler IT)\``;

const LETTER_EN = `{{badges}}

Dear Hiring Team,

I am writing to express my strong interest in the position.

With a background in data engineering and full-stack development, I bring …

Kind regards,
Nicolas Mischler`;

const LETTER_DE = `{{badges}}

Sehr geehrte Damen und Herren

Mit grossem Interesse bewerbe ich mich auf die ausgeschriebene Stelle.

Mit meinem Hintergrund in Data Engineering und Full-Stack-Entwicklung bringe ich ...

Freundliche Gruesse
Nicolas Mischler`;

/** Starter text for a document in a language (used by "Vorlage einfuegen"). */
export function starterFor(doc: "readme" | "letter", lang: Lang): string {
  if (doc === "readme") return lang === "de" ? README_DE : README_EN;
  return lang === "de" ? LETTER_DE : LETTER_EN;
}
