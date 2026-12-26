import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Markdown from "@/app/_components/Markdown";
import {
  extractMentionUserIds,
  findMentionQuery,
  formatMention,
  insertMention,
  MAX_MENTIONS_PER_COMMENT,
  MENTION_LINK_PREFIX,
  mentionUrlTransform,
} from "@/lib/mentions";

describe("mentions", () => {
  it("exports expected constants", () => {
    expect(MENTION_LINK_PREFIX).toBe("mention:");
    expect(MAX_MENTIONS_PER_COMMENT).toBe(20);
  });

  it("extractMentionUserIds extracts unique ids and ignores duplicates", () => {
    const md =
      "Hey @[Mai Tran](mention:u1) and @[Long](mention:u2), cc @[Mai](mention:u1)";
    expect(extractMentionUserIds(md)).toEqual(["u1", "u2"]);
  });

  it("extractMentionUserIds ignores mentions inside inline and fenced code", () => {
    const md = [
      "Real @[Real](mention:u1)",
      "Inline `@[Fake](mention:u3)`",
      "```",
      "@[Fake](mention:u4)",
      "```",
      "~~~ts",
      "@[Fake](mention:u5)",
      "~~~",
      "After @[After](mention:u2)",
    ].join("\n");
    expect(extractMentionUserIds(md)).toEqual(["u1", "u2"]);
  });

  it("extractMentionUserIds skips blank, whitespace, and NUL ids", () => {
    const md = [
      "@[Empty](mention:)",
      "@[Space](mention:   )",
      "@[Two](mention:u1 u2)",
      "@[Nul](mention:u\u00001)",
      "@[Ok](mention:u9)",
    ].join(" ");
    expect(extractMentionUserIds(md)).toEqual(["u9"]);
  });

  it("extractMentionUserIds handles escaped brackets in formatted names", () => {
    const md = `Ping ${formatMention("A [Team]", "u1")}`;
    expect(extractMentionUserIds(md)).toEqual(["u1"]);
  });

  it("extractMentionUserIds caps at MAX_MENTIONS_PER_COMMENT", () => {
    const md = Array.from(
      { length: MAX_MENTIONS_PER_COMMENT + 5 },
      (_, i) => `@[User ${i}](mention:u${i})`
    ).join(" ");
    const ids = extractMentionUserIds(md);
    expect(ids).toHaveLength(MAX_MENTIONS_PER_COMMENT);
    expect(ids[0]).toBe("u0");
    expect(ids[MAX_MENTIONS_PER_COMMENT - 1]).toBe(
      `u${MAX_MENTIONS_PER_COMMENT - 1}`
    );
  });

  it("findMentionQuery matches @query preceded by start or whitespace", () => {
    expect(findMentionQuery("hi @ma", 6)).toEqual({ start: 3, query: "ma" });
    expect(findMentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(findMentionQuery("hi\n@ma", 6)).toEqual({ start: 3, query: "ma" });
    expect(findMentionQuery("a@b.com", 7)).toBeNull();
    expect(findMentionQuery("hi @a b", 7)).toBeNull();
  });

  it("insertMention replaces range with formatted mention and trailing space", () => {
    const res = insertMention("hi @ma!", 3, 6, "Mai Tran", "u1");
    expect(res).toEqual({
      value: "hi @[Mai Tran](mention:u1) !",
      cursor: "hi @[Mai Tran](mention:u1) ".length,
    });

    const escaped = insertMention("@a", 0, 2, "A [B]", "u2");
    expect(escaped).toEqual({
      value: "@[A \\[B\\]](mention:u2) ",
      cursor: "@[A \\[B\\]](mention:u2) ".length,
    });
  });

  it("mentionUrlTransform allows mention: and safe URLs and blocks dangerous schemes", () => {
    expect(mentionUrlTransform("mention:u1")).toBe("mention:u1");
    expect(mentionUrlTransform("mention:")).toBe("");
    expect(mentionUrlTransform("mention:u1 u2")).toBe("");
    expect(mentionUrlTransform("mention:u1\u0000")).toBe("");

    expect(mentionUrlTransform("https://example.com")).toBe(
      "https://example.com"
    );
    expect(mentionUrlTransform("http://example.com/a?b=1")).toBe(
      "http://example.com/a?b=1"
    );
    expect(mentionUrlTransform("mailto:a@b.com")).toBe("mailto:a@b.com");
    expect(mentionUrlTransform("tel:+1234567890")).toBe("tel:+1234567890");
    expect(mentionUrlTransform("/issues/1?x=a:b")).toBe("/issues/1?x=a:b");
    expect(mentionUrlTransform("#heading:1")).toBe("#heading:1");
    expect(mentionUrlTransform("?tab=a:b")).toBe("?tab=a:b");
    expect(mentionUrlTransform("docs/readme")).toBe("docs/readme");

    expect(mentionUrlTransform("javascript:alert(1)")).toBe("");
    expect(mentionUrlTransform("data:text/html,<script>")).toBe("");
    expect(mentionUrlTransform("vbscript:msgbox(1)")).toBe("");
    expect(mentionUrlTransform("  javascript:alert(1)")).toBe("");
  });
});

const renderMarkdown = (
  markdown: string,
  mentionNames?: Record<string, string>
) => renderToStaticMarkup(jsx(Markdown, { children: markdown, mentionNames }));

describe("Markdown mention rendering", () => {
  it("renders a single @ inside a non-link span using mentionNames", () => {
    const html = renderMarkdown("Hi @[Mai Tran](mention:u1)!", {
      u1: "Mai Updated",
    });
    expect(html).toContain("<span");
    expect(html).toContain(">@Mai Updated</span>");
    expect(html).not.toContain("@@");
    expect(html).not.toContain(">Hi @<");
    expect(html).not.toContain("<a");
    expect(html.match(/@/g)).toHaveLength(1);
  });

  it("falls back to the link label when mentionNames omits the id", () => {
    const html = renderMarkdown("Hi @[Mai Tran](mention:u1)!", {});
    expect(html).toContain(">@Mai Tran</span>");
    expect(html).not.toContain("@@");
    expect(html).not.toContain(">Hi @<");
    expect(html.match(/@/g)).toHaveLength(1);
  });

  it("strips the leading @ inside formatting and preserves @ before normal links", () => {
    const bold = renderMarkdown("**@[Mai](mention:u1)**", { u1: "Mai" });
    expect(bold).toContain("<strong><span");
    expect(bold).toContain(">@Mai</span></strong>");
    expect(bold.match(/@/g)).toHaveLength(1);

    const normalLink = renderMarkdown("Hi @[site](https://example.com)");
    expect(normalLink).toContain('Hi @<a href="https://example.com"');
  });

  it("does not emit href=\"javascript:\" for unsafe links", () => {
    const html = renderMarkdown("[click](javascript:alert(1))");
    expect(html).not.toContain('href="javascript:');
  });
});
