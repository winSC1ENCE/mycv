/** Central list of `data-testid` values of the radio (contract for all components and specs). */
export const TID = {
  // kept from the existing radio
  root: "radio-root",
  start: "radio-start",
  heroTimeline: "radio-hero-timeline",
  lang: "radio-lang",
  theme: "radio-theme",
  keyOpen: "radio-key-open",
  keyDialog: "radio-key-dialog",
  keyNotice: "radio-key-notice",
  keyNoticeClose: "radio-key-notice-close",
  toolsMenu: "radio-tools-menu",
  footer: "radio-footer",
  footerPrivacy: "radio-footer-privacy",
  footerClassic: "radio-footer-classic",
  footerMail: "radio-footer-mail",
  timelineLive: "radio-timeline-live",
  // new
  player: "radio-player",
  playerClose: "radio-player-close",
  playerPlay: "radio-player-play",
  playerPrev: "radio-player-prev",
  playerNext: "radio-player-next",
  tl: "radio-tl",
  flip: "radio-flip",
  onAir: "radio-onair",
  grain: "radio-grain",
  sound: "radio-sound",
} as const;

/** Preset button of a station, e.g. `radio-preset-exp`. */
export const presetId = (id: string): string => `radio-preset-${id}`;
/** Lane of the time travel, e.g. `radio-tl-lane-work`. */
export const laneId = (kind: string): string => `radio-tl-lane-${kind}`;
/** Prefix of the media tiles (`radio-media-*`, kept from the existing radio). */
export const MEDIA_PREFIX = "radio-media-";
