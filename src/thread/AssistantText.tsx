import type { ReactNode } from "react";

/**
 * A small markdown subset: paragraphs, lists, **bold**, [links](https://…) and bare
 * https links. Text becomes React nodes; HTML in the text is shown as text.
 */
export function AssistantText({ text }: { text: string }) {
  return (
    <div data-kind="text" className="flex flex-col gap-3 break-words">
      {text
        .trim()
        .split(/\n{2,}/)
        .map((block, i) => {
          const lines = block.split("\n");
          if (lines.every((l) => /^\s*(?:[-*]|\d+\.)\s+/.test(l))) {
            const ordered = /^\s*\d+\./.test(lines[0]);
            const List = ordered ? "ol" : "ul";
            return (
              <List key={i} className={`flex flex-col gap-1 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>
                {lines.map((l, j) => (
                  <li key={j}>{inline(l.replace(/^\s*(?:[-*]|\d+\.)\s+/, ""))}</li>
                ))}
              </List>
            );
          }
          return (
            <p key={i} className="whitespace-pre-wrap">
              {inline(block)}
            </p>
          );
        })}
    </div>
  );
}

const TOKEN = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+)/g;

function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1]) out.push(<strong key={m.index}>{m[1]}</strong>);
    else out.push(link(m[3] ?? m[4], m[2] ?? m[4], m.index));
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

function link(href: string, label: string, key: number) {
  return (
    <a key={key} href={href} target="_blank" rel="noreferrer noopener" className="underline decoration-rule underline-offset-2 hover:decoration-fg">
      {label}
    </a>
  );
}
