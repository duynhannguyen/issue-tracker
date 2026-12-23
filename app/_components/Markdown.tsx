import ReactMarkdown from "react-markdown";

/** Text that a member wrote. */
const Markdown = ({ children }: { children: string }) => (
  <ReactMarkdown
    components={{
      // A new tab, so that a click doesn't lose a half-written comment.
      a: ({ href, title, children }) => (
        <a
          href={href}
          title={title}
          target="_blank"
          rel="noopener noreferrer"
        >
          {children}
        </a>
      ),
    }}
  >
    {children}
  </ReactMarkdown>
);

export default Markdown;
