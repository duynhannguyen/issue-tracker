export const MENTION_LINK_PREFIX = "mention:";
export const MAX_MENTIONS_PER_COMMENT = 20;

export type MentionEntry = { name: string; userId: string };

const MENTION_PATTERN = /\[(?:\\.|[^\\\]])*\]\(mention:([^)]*)\)/g;
const DECODABLE_MENTION_PATTERN = /@\[((?:\\.|[^\\\]])*)\]\(mention:([^)]*)\)/g;
const SAFE_PROTOCOL = /^(https?|mailto|tel)$/i;

function unescapeMentionLabel(label: string): string {
  return label.replace(/\\([\\[\]])/g, "$1");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits markdown into alternating non-code and code segments (fenced blocks
 * and inline code spans) so transforms can leave code untouched.
 */
function mapOutsideCode(
  text: string,
  transform: (segment: string) => string
): string {
  const lines = text.split(/(\r?\n)/);
  const out: string[] = [];
  let fence: { char: string; len: number } | null = null;
  let plain = "";

  const flushPlain = () => {
    if (!plain) return;
    // Transform outside inline code spans (`...`).
    const parts = plain.split(/(`+[\s\S]*?`+)/);
    for (let i = 0; i < parts.length; i++) {
      out.push(i % 2 === 0 ? transform(parts[i]) : parts[i]);
    }
    plain = "";
  };

  for (let i = 0; i < lines.length; i++) {
    const chunk = lines[i];
    const isNewline = i % 2 === 1;
    if (isNewline) {
      if (fence) out.push(chunk);
      else plain += chunk;
      continue;
    }

    if (fence) {
      out.push(chunk);
      const close = chunk.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        close &&
        close[1][0] === fence.char &&
        close[1].length >= fence.len
      ) {
        fence = null;
      }
      continue;
    }

    const open =
      chunk.match(/^ {0,3}(`{3,})[^`]*$/) ?? chunk.match(/^ {0,3}(~{3,})/);
    if (open) {
      flushPlain();
      fence = { char: open[1][0], len: open[1].length };
      out.push(chunk);
      continue;
    }

    plain += chunk;
  }

  flushPlain();
  return out.join("");
}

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

/** Inserts readable `@Name ` into the editor input instead of raw markdown. */
export function insertPlainMention(
  text: string,
  start: number,
  cursor: number,
  name: string
): { value: string; cursor: number } {
  const mention = `@${name} `;
  return {
    value: text.slice(0, start) + mention + text.slice(cursor),
    cursor: start + mention.length,
  };
}

/**
 * Turns stored `@[Name](mention:<id>)` tokens into readable `@Name` text for
 * editing, leaving code blocks and inline code untouched.
 */
export function decodeMentionsForEditor(
  markdown: string,
  mentionNames?: Record<string, string>
): { text: string; mentions: MentionEntry[] } {
  const mentions: MentionEntry[] = [];
  const text = mapOutsideCode(markdown, (segment) =>
    segment.replace(DECODABLE_MENTION_PATTERN, (raw, rawLabel, id) => {
      if (!id || id.includes("\u0000") || /\s/.test(id)) return raw;
      const name =
        mentionNames && Object.hasOwn(mentionNames, id)
          ? mentionNames[id]
          : unescapeMentionLabel(rawLabel);
      mentions.push({ name, userId: id });
      return `@${name}`;
    })
  );
  return { text, mentions };
}

/**
 * Encodes readable `@Name` mentions back into `@[Name](mention:<id>)` tokens
 * before submitting, leaving code blocks, inline code, emails, and partial
 * edits untouched.
 */
export function encodeMentionsForSubmit(
  text: string,
  mentions: MentionEntry[]
): string {
  if (mentions.length === 0) return text;

  const queues = new Map<string, string[]>();
  const singleId = new Map<string, string | null>();
  for (const { name, userId } of mentions) {
    if (!name || !userId) continue;
    const list = queues.get(name) ?? [];
    list.push(userId);
    queues.set(name, list);
    const prev = singleId.get(name);
    singleId.set(name, prev === undefined || prev === userId ? userId : null);
  }

  const names = Array.from(queues.keys()).sort((a, b) => b.length - a.length);
  if (names.length === 0) return text;

  const pattern = new RegExp(
    `(^|[\\s(])@(${names.map(escapeRegExp).join("|")})(?=$|[\\s.,!?;:)\\]])`,
    "g"
  );

  return mapOutsideCode(text, (segment) =>
    segment.replace(pattern, (raw, prefix, name) => {
      const list = queues.get(name);
      const userId =
        list && list.length > 0 ? list.shift()! : singleId.get(name);
      if (!userId) return raw;
      return `${prefix}${formatMention(name, userId)}`;
    })
  );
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
