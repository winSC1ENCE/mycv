import type { Page } from "@playwright/test";
import { TID } from "../../../src/radio/testids";

/**
 * Open the tools tray behind the menu button when it is shown (phones, below 520 px);
 * wider screens show the tools inline and nothing happens.
 */
export async function openTools(page: Page): Promise<void> {
  const menu = page.getByTestId(TID.toolsMenu);
  if (!(await menu.isVisible())) return;
  if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  await page.locator(".radio-root .tools.open .tray").waitFor({ state: "visible" });
}

/** Click a home tool (language, theme, sound, key) on any screen width. */
export async function clickTool(page: Page, id: string): Promise<void> {
  await openTools(page);
  await page.getByTestId(id).click();
}

/**
 * Undo the deliberate phone deviations of #151 (tools menu, compact control bar, no
 * caption zone in the CV show) so baselines can still be compared with the POC.
 */
export const POC_PHONE_CSS = `
.radio-root .tools .mnu { display: none !important; }
.radio-root .tools .tray { position: static !important; visibility: visible !important;
  opacity: 1 !important; transform: none !important; padding: 0 !important; border: 0 !important;
  background: none !important; box-shadow: none !important; }
.pl .prog { min-height: 41px !important; height: auto !important; padding: 8px 18px 0 !important; }
.pl .rest { display: block !important; }
.pl .pctl { gap: 12px !important; padding: 8px 14px max(14px, env(safe-area-inset-bottom)) !important; }
.pl .pctl .iconb { width: 52px !important; height: 52px !important; }
.pl .pctl .iconb.big { width: 66px !important; height: 66px !important;
  box-shadow: 0 10px 24px color-mix(in srgb, var(--accent) 36%, transparent) !important; }
.pl .pctl .iconb.big svg { width: 26px !important; height: 26px !important; }
.pl[data-mode="cv"] .pcap.blank { display: flex !important; }
`;

/** Add {@link POC_PHONE_CSS} to the page; returns the style element handle. */
export async function undoPhoneDeviations(page: Page) {
  return page.addStyleTag({ content: POC_PHONE_CSS });
}
