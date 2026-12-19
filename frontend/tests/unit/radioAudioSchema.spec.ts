import { describe, expect, it } from "vitest";
import type { components } from "@/api/generated";
import { clipUrl } from "@/radio/audio/clipSpeech";
import type { RadioAudio } from "@/radio/types";

type GeneratedRadioAudio = components["schemas"]["RadioAudio"];

/**
 * The radio keeps its own, narrower `RadioAudio` type (station and intro keys as unions) and does
 * not import the generated schema. This assignment is checked by `vue-tsc`: if the backend
 * payload drifts from the radio type, the type check fails.
 */
function asRadioAudio(audio: GeneratedRadioAudio): RadioAudio {
  return audio;
}

describe("radio audio payload vs generated schema", () => {
  it("accepts the generated payload shape", () => {
    const payload: GeneratedRadioAudio = {
      show: true,
      timetravel: true,
      langs: ["de", "en"],
      stations: { role: { de: "/media/audio/a.mp3" } },
      chapters: { "12": { en: "/media/audio/b.mp3?sig=x" } },
      intro: { all: { de: "/media/audio/c.mp3" } },
      outro: {},
      durations: { "/media/audio/a.mp3": 1500 },
    };
    const audio = asRadioAudio(payload);
    expect(clipUrl(audio, { kind: "station", id: "role" }, "de", "all")).toBe("/media/audio/a.mp3");
    expect(clipUrl(audio, { kind: "episode", id: 12, intro: false }, "en", "all")).toBe(
      "/media/audio/b.mp3?sig=x",
    );
    expect(clipUrl(audio, { kind: "outro" }, "de", "all")).toBeNull();
  });
});
