"""Plan (default, dry run) or generate (``--yes``) radio clips with ElevenLabs (U5).

Uses the same plan and generation logic as ``/api/admin/audio/plan/`` and
``/api/admin/audio/generate/``. Without ``ELEVENLABS_API_KEY`` ``--yes`` fails.
"""

from __future__ import annotations

from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.cv.audio import planning
from apps.cv.audio.state import primary_person


class Command(BaseCommand):
    help = "Show the generation plan (count, characters, cost); generate it with --yes."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--kind", help="chapter, station, intro or outro.")
        parser.add_argument("--chapter-kind", help="work, education, hobby, milestone, project.")
        parser.add_argument("--lang", help="de or en.")
        parser.add_argument("--yes", action="store_true", help="Generate (costs money).")

    def handle(self, *args: Any, **options: Any) -> None:
        person = primary_person(published_only=False)
        if person is None:
            raise CommandError("No Person record exists.")
        scope = planning.PlanScope(
            kind=options["kind"], chapter_kind=options["chapter_kind"], lang=options["lang"]
        )
        errors = planning.scope_errors(scope)
        if errors:
            raise CommandError(str(errors))
        plan = planning.build_plan(person, scope)
        payload = planning.plan_payload(plan)
        cost = payload["estimated_cost"]
        cost_text = "no price set" if cost is None else f"{cost:.2f} {payload['currency']}"
        self.stdout.write(
            f"clips={payload['count']} characters={payload['characters']} "
            f"seconds={payload['estimated_seconds']} cached={payload['cached']} cost={cost_text}"
        )
        for item in payload["items"]:
            self.stdout.write(f"  {item['label']} {item['lang']} {item['characters']} chars")
        if not options["yes"]:
            self.stdout.write("Dry run: nothing generated (use --yes to generate).")
            return
        try:
            result = planning.generate(person, scope, plan.hashes)
        except planning.GenerateError as exc:
            raise CommandError(f"{exc.code}: {exc.detail}") from None
        self.stdout.write(f"generated={result['count']} characters={result['characters']}")
