import ReactMarkdown from "react-markdown";
import { MENTION_LINK_PREFIX, mentionUrlTransform } from "@/lib/mentions";

type MarkdownNode = {
  type?: string;
  value?: string;
  url?: string;
  children?: MarkdownNode[];
};

// formatMention writes "@[Name](mention:id)" so the stored text stays readable,
// which puts "@" outside the link; move it into the pill by dropping one trailing "@".
function stripMentionPrefix(node: MarkdownNode) {
  if (!node.children || node.type === "code" || node.type === "inlineCode") {
    return;
  }

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const prev = i > 0 ? node.children[i - 1] : undefined;
    if (
      prev?.type === "text" &&
      typeof prev.value === "string" &&
      prev.value.endsWith("@") &&
      child.type === "link" &&
      typeof child.url === "string" &&
      mentionUrlTransform(child.url).startsWith(MENTION_LINK_PREFIX)
    ) {
      prev.value = prev.value.slice(0, -1);
    }
    stripMentionPrefix(child);
  }
}

const remarkStripMentionAt = () => (tree: MarkdownNode) => {
  stripMentionPrefix(tree);
};

/** Text that a member wrote. */
const Markdown = ({
  children,
  mentionNames,
}: {
  children: string;
  mentionNames?: Record<string, string>;
}) => (
  <ReactMarkdown
    remarkPlugins={[remarkStripMentionAt]}
    urlTransform={mentionUrlTransform}
    components={{
      // A new tab, so that a click doesn't lose a half-written comment.
      a: ({ href, title, children }) => {
        if (href?.startsWith(MENTION_LINK_PREFIX)) {
          const id = href.slice(MENTION_LINK_PREFIX.length);
          const name =
            mentionNames && Object.hasOwn(mentionNames, id)
              ? mentionNames[id]
              : undefined;
          return (
            <span className="rounded bg-[--accent-a3] px-1 font-medium text-[--accent-11]">
              @{name ?? String(children).replace(/^@/, "")}
            </span>
          );
        }

        return (
          <a
            href={href}
            title={title}
            target="_blank"
            rel="noopener noreferrer"
          >
            {children}
          </a>
        );
      },
    }}
  >
    {children}
  </ReactMarkdown>
);

export default Markdown;
