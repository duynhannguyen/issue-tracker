import ReactMarkdown from "react-markdown";
import { MENTION_LINK_PREFIX, mentionUrlTransform } from "@/lib/mentions";

/** Text that a member wrote. */
const Markdown = ({
  children,
  mentionNames,
}: {
  children: string;
  mentionNames?: Record<string, string>;
}) => (
  <ReactMarkdown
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
