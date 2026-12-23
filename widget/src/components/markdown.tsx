import * as React from 'react';

/**
 * Renderer Markdown ringan (tanpa dependency) untuk jawaban RAG.
 * Mendukung heading, paragraf, bullet/numbered list, blockquote, code block,
 * inline code, bold, dan italic. Semua konten dirender sebagai text node (aman dari XSS).
 */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-background/70 px-1 py-0.5 font-mono text-[11.5px] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

type Block =
  | { type: 'paragraph'; lines: string[] }
  | { type: 'heading'; level: number; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'code'; language: string; code: string };

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Heading
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1]!.length,
        text: heading[2]!.trim(),
      });
      i += 1;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]!.trim())) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Paragraph: kumpulkan baris berurutan sampai ketemu baris kosong / blok lain
    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i]!.trim();
      if (
        !current ||
        /^#{1,4}\s+/.test(current) ||
        /^[-*•]\s+/.test(current) ||
        /^\d+[.)]\s+/.test(current) ||
        /^>\s?/.test(current) ||
        current.startsWith('```')
      ) {
        break;
      }
      paragraphLines.push(current);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paragraphLines });
  }

  return blocks;
}

const HEADING_CLASS: Record<number, string> = {
  1: 'mb-2 mt-3 text-[15px] font-bold leading-snug text-foreground first:mt-0',
  2: 'mb-1.5 mt-3 text-[14px] font-bold leading-snug text-foreground first:mt-0',
  3: 'mb-1.5 mt-2.5 text-[13px] font-semibold leading-snug text-foreground first:mt-0',
  4: 'mb-1 mt-2 text-[12.5px] font-semibold leading-snug text-foreground first:mt-0',
};

export function MarkdownContent({ text }: { text: string }) {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);

  return (
    <div className="ce-markdown text-[13px] leading-relaxed text-foreground">
      {blocks.map((block, blockIndex) => {
        const key = `b-${blockIndex}`;
        switch (block.type) {
          case 'heading': {
            const Tag = `h${Math.min(Math.max(block.level, 1), 4)}` as
              | 'h1'
              | 'h2'
              | 'h3'
              | 'h4';
            return (
              <Tag key={key} className={HEADING_CLASS[block.level] ?? HEADING_CLASS[3]}>
                {renderInline(block.text, key)}
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={key} className="mb-2 last:mb-0">
                {block.lines.map((line, lineIndex) => (
                  <React.Fragment key={`${key}-l-${lineIndex}`}>
                    {lineIndex > 0 && <br />}
                    {renderInline(line, `${key}-l-${lineIndex}`)}
                  </React.Fragment>
                ))}
              </p>
            );
          case 'ul':
            return (
              <ul key={key} className="mb-2 list-disc space-y-1 pl-4 last:mb-0">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-i-${itemIndex}`} className="pl-0.5">
                    {renderInline(item, `${key}-i-${itemIndex}`)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="mb-2 list-decimal space-y-1 pl-4 last:mb-0">
                {block.items.map((item, itemIndex) => (
                  <li key={`${key}-i-${itemIndex}`} className="pl-0.5">
                    {renderInline(item, `${key}-i-${itemIndex}`)}
                  </li>
                ))}
              </ol>
            );
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="mb-2 border-l-2 border-primary/40 pl-2.5 text-muted-foreground last:mb-0"
              >
                {block.lines.map((line, lineIndex) => (
                  <React.Fragment key={`${key}-l-${lineIndex}`}>
                    {lineIndex > 0 && <br />}
                    {renderInline(line, `${key}-l-${lineIndex}`)}
                  </React.Fragment>
                ))}
              </blockquote>
            );
          case 'code':
            return (
              <pre
                key={key}
                className="mb-2 overflow-x-auto rounded-lg bg-slate-950 p-2.5 text-[11.5px] leading-relaxed text-slate-100 last:mb-0"
              >
                <code className="font-mono">{block.code}</code>
              </pre>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
