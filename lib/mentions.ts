export const MENTION_LINK_PREFIX = "mention:";
export const MAX_MENTIONS_PER_COMMENT = 20;

const MENTION_PATTERN = /\[(?:\\.|[^\\\]])*\]\(mention:([^)]*)\)/g;
const SAFE_PROTOCOL = /^(https?|mailto|tel)$/i;

function stripCode(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let fence: { char: string; len: number } | null = null;

  for (const line of lines) {
    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        close &&
        close[1][0] === fence.char &&
        close[1].length >= fence.len
      ) {
        fence = null;
      }
      continue;
    }

    // Backtick fence info strings cannot contain backticks (CommonMark).
    const open =
      line.match(/^ {0,3}(`{3,})[^`]*$/) ?? line.match(/^ {0,3}(~{3,})/);
    if (open) {
      fence = { char: open[1][0], len: open[1].length };
      continue;
    }

    out.push(line);
  }

  return out.join("\n").replace(/(`+)([\s\S]*?)\1/g, "");
}

export function extractMentionUserIds(markdown: string): string[] {
  const cleaned = stripCode(markdown);
  const seen = new Set<string>();
  const ids: string[] = [];
  let match: RegExpExecArray | null;

  MENTION_PATTERN.lastIndex = 0;
  while ((match = MENTION_PATTERN.exec(cleaned)) !== null) {
    const id = match[1];
    if (!id || id.includes("\u0000") || /\s/.test(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_MENTIONS_PER_COMMENT) break;
  }

  return ids;
}

export function formatMention(name: string, userId: string): string {
  const safeName = name.replace(/([\\[\]])/g, "\\$1");
  return `@[${safeName}](${MENTION_LINK_PREFIX}${userId})`;
}

export function findMentionQuery(
  text: string,
  cursor: number
): { start: number; query: string } | null {
  const clamped = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, clamped);
  const match = before.match(/(^|\s)(@[^\s]*)$/);
  if (!match) return null;
  const token = match[2];
  return {
    start: before.length - token.length,
    query: token.slice(1),
  };
}

export function insertMention(
  text: string,
  start: number,
  cursor: number,
  name: string,
  userId: string
): { value: string; cursor: number } {
  const mention = `${formatMention(name, userId)} `;
  return {
    value: text.slice(0, start) + mention + text.slice(cursor),
    cursor: start + mention.length,
  };
}

export function mentionUrlTransform(url: string): string {
  if (url.startsWith(MENTION_LINK_PREFIX)) {
    const id = url.slice(MENTION_LINK_PREFIX.length);
    if (id.length === 0 || /[\s\u0000]/.test(url)) return "";
    return url;
  }

  const colon = url.indexOf(":");
  const questionMark = url.indexOf("?");
  const numberSign = url.indexOf("#");
  const slash = url.indexOf("/");

  if (
    colon === -1 ||
    (slash !== -1 && colon > slash) ||
    (questionMark !== -1 && colon > questionMark) ||
    (numberSign !== -1 && colon > numberSign) ||
    SAFE_PROTOCOL.test(url.slice(0, colon))
  ) {
    return url;
  }

  return "";
}
