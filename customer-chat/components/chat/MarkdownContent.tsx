import type { ReactNode } from "react";

interface MarkdownContentProps {
  content: string;
}

const INLINE_TOKEN_REGEX =
  /(`[^`]+`|!\[[^\]]*\]\(https?:\/\/[^\s)]+\)|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*\*(?:(?!\*\*\*).)+?\*\*\*|\*\*(?:(?!\*\*).)+?\*\*|__[^_]+?__|(?<!\*)\*[^*\n]+?\*(?!\*)|(?<![a-zA-Z0-9])_[^_\n]+?_(?![a-zA-Z0-9]))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(INLINE_TOKEN_REGEX);
  const nodes: ReactNode[] = [];

  parts.forEach((part, idx) => {
    if (!part) return;
    const key = `${keyPrefix}-${idx}`;

    // Inline code
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>,
      );
      return;
    }

    // Markdown image ![alt](https://...)
    const imgMatch = part.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (imgMatch) {
      const altText = imgMatch[1].trim() || "Product image";
      const imgUrl = imgMatch[2];
      nodes.push(
        <a
          key={key}
          href={imgUrl}
          target="_blank"
          rel="noreferrer"
          className="my-2 inline-block max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgUrl}
            alt={altText}
            className="max-h-56 w-full bg-white object-contain"
          />
        </a>,
      );
      return;
    }

    // Markdown link [label](https://...)
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (linkMatch) {
      nodes.push(
        <a
          key={key}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-indigo-600 underline hover:text-indigo-700"
        >
          {linkMatch[1]}
        </a>,
      );
      return;
    }

    // Bold + Italic ***text***
    if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          <em>{renderInline(part.slice(3, -3), key)}</em>
        </strong>,
      );
      return;
    }

    // Bold **text** or __text__
    if (
      ((part.startsWith("**") && part.endsWith("**")) ||
        (part.startsWith("__") && part.endsWith("__"))) &&
      part.length > 4
    ) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          {renderInline(part.slice(2, -2), key)}
        </strong>,
      );
      return;
    }

    // Italic *text* or _text_
    if (
      ((part.startsWith("*") && part.endsWith("*")) ||
        (part.startsWith("_") && part.endsWith("_"))) &&
      part.length > 2
    ) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(part.slice(1, -1), key)}
        </em>,
      );
      return;
    }

    nodes.push(part);
  });

  return nodes;
}

export default function MarkdownContent({ content }: MarkdownContentProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = line.match(/^\s*(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const sizeClass =
        level === 1 ? "text-base" : level === 2 ? "text-[15px]" : "text-sm";
      blocks.push(
        <p
          key={`h-${i}`}
          className={`${sizeClass} font-semibold text-slate-900`}
        >
          {renderInline(headingMatch[2].trim(), `h-${i}`)}
        </p>,
      );
      i += 1;
      continue;
    }

    // Unordered list (* item, - item, • item)
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: { text: string; nested: boolean; lineIdx: number }[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const match = lines[i].match(/^(\s*)[-*•]\s+(.*)$/);
        if (match) {
          items.push({
            text: match[2],
            nested: match[1].length >= 2,
            lineIdx: i,
          });
        }
        i += 1;
      }

      blocks.push(
        <ul key={`ul-${items[0].lineIdx}`} className="list-disc space-y-1 pl-5">
          {items.map((item) => (
            <li
              key={`li-${item.lineIdx}`}
              className={item.nested ? "ml-4 list-[circle]" : undefined}
            >
              {renderInline(item.text, `ul-${item.lineIdx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. item)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: { text: string; lineIdx: number }[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const match = lines[i].match(/^\s*\d+\.\s+(.*)$/);
        if (match) {
          items.push({ text: match[1], lineIdx: i });
        }
        i += 1;
      }

      blocks.push(
        <ol
          key={`ol-${items[0].lineIdx}`}
          className="list-decimal space-y-1 pl-5"
        >
          {items.map((item) => (
            <li key={`oli-${item.lineIdx}`}>
              {renderInline(item.text, `ol-${item.lineIdx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Normal paragraph (collect consecutive non-empty, non-list/heading lines)
    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p key={`p-${startIdx}`} className="whitespace-pre-wrap break-words">
        {paraLines.map((pLine, pIdx) => (
          <span key={`pl-${startIdx}-${pIdx}`}>
            {pIdx > 0 && "\n"}
            {renderInline(pLine, `p-${startIdx}-${pIdx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="space-y-2 break-words">{blocks}</div>;
}
