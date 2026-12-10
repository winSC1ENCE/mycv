/** A piece of text; `href` is set for a link. */
export interface LinkSegment {
  text: string;
  href: string | null;
}

const SAFE = /^(https?:\/\/|mailto:)/i;
// Markdown link `[label](url)` or a bare http(s) URL (stops at whitespace and closing brackets).
const TOKEN = /\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"])/gi;

/**
 * Split text into plain and link segments. Only http(s) and mailto targets become
 * links; anything else (javascript:, data:) stays as the original text.
 *
 * @param text Text as entered in the admin.
 */
export function linkSegments(text: string): LinkSegment[] {
  const out: LinkSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    const [whole, label, target, bare] = m;
    const href = bare ?? target ?? "";
    if (start > last) out.push({ text: text.slice(last, start), href: null });
    if (SAFE.test(href)) out.push({ text: bare ?? label ?? href, href });
    else out.push({ text: whole, href: null });
    last = start + whole.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), href: null });
  return out;
}
