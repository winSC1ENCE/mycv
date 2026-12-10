import type { Page } from "@playwright/test";
import { TID, laneId, presetId } from "../../../src/radio/testids";
import { clickTool } from "./home-tools";
import { POC_KEY, mockPocCv } from "./poc-data";
import { makeDeterministic } from "./geometry";

export interface Scenario {
  name: string;
  width: number;
  height: number;
  theme: "light" | "dark";
  lang: "de" | "en";
  withKey: boolean;
  reducedMotion: boolean;
}

export const VIEWPORTS: readonly [number, number][] = [
  [390, 844],
  [390, 600],
  [768, 1024],
  [1280, 800],
  [1280, 600],
  [1920, 1080],
];

/** Prepare a page: POC data mock, fixed date/random, theme, language, optional key. */
export async function preparePage(page: Page, s: Scenario): Promise<void> {
  await mockPocCv(page);
  await makeDeterministic(page);
  await page.addInitScript(
    ([theme, lang, key]) => {
      localStorage.setItem("mycv:radio-theme", theme);
      localStorage.setItem("mycv:locale", lang);
      if (key) localStorage.setItem("mycv:access_key", key);
    },
    [s.theme, s.lang, s.withKey ? POC_KEY : ""],
  );
  await page.emulateMedia({ reducedMotion: s.reducedMotion ? "reduce" : "no-preference" });
  await page.goto("/");
}

/** One action of the stability run; `run` changes the UI, the harness then measures. */
export interface Step {
  name: string;
  run: (page: Page) => Promise<void>;
}

const click = (id: string) => async (page: Page) => {
  await page.getByTestId(id).click();
};

/** Steps of the stability run (plan section 7); the order starts at home and ends at home. */
export const STEPS: readonly Step[] = [
  { name: "language", run: (page) => clickTool(page, TID.lang) },
  { name: "theme", run: (page) => clickTool(page, TID.theme) },
  { name: "sound", run: (page) => clickTool(page, TID.sound) },
  { name: "preset exp", run: click(presetId("exp")) },
  { name: "next", run: click(TID.playerNext) },
  { name: "play/pause", run: click(TID.playerPlay) },
  { name: "close", run: click(TID.playerClose) },
  { name: "time travel", run: click(TID.heroTimeline) },
  { name: "filter hobby", run: click(laneId("hobby")) },
  { name: "filter back", run: click(laneId("hobby")) },
  { name: "next chapter", run: click(TID.playerNext) },
  { name: "close time travel", run: click(TID.playerClose) },
];
