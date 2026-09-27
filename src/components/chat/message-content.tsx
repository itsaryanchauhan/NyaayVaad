import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function safeHttpUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? value : null;
  } catch {
    return null;
  }
}

export function MessageContent({ content }: { content: string }) {
  return (
    <div className="message-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const safeHref = safeHttpUrl(href);
            return safeHref ? (
              <a href={safeHref} target="_blank" rel="noreferrer">
                {children}
              </a>
            ) : <span>{children}</span>;
          },
          table: ({ children }) => (
            <div className="message-table-scroll">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
