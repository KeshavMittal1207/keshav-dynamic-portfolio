import React from 'react';

const SAFE_URL_RE = /^(https?:\/\/|mailto:|\/)/i;

/**
 * Parses inline markdown syntax (`code`, **bold**, *italic*, [label](url))
 * into React nodes without dangerouslySetInnerHTML.
 */
function renderInline(text, keyPrefix = 'inline') {
  if (!text) return null;

  // Match inline code, links, bold (**), or italic (*) without breaking snake_case tokens like ROLE_ADMIN
  const tokenRe = /(`[^`\n]+`)|(\[[^\]\n]+\]\([^)\s]+\))|(\*\*[^*\n]+?\*\*)|(\*(?!\s)[^*\n]+?(?<!\s)\*)/g;
  const nodes = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const [full, codeToken, linkToken, boldToken, italicToken] = match;
    const key = `${keyPrefix}-${idx++}`;

    if (codeToken) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-accent/10 border border-brand-border/60 text-accent font-mono text-[12.5px] font-medium break-words"
        >
          {codeToken.slice(1, -1)}
        </code>
      );
    } else if (linkToken) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(linkToken);
      if (linkMatch && SAFE_URL_RE.test(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-accent font-medium underline underline-offset-2 hover:opacity-80 transition-opacity"
          >
            {renderInline(linkMatch[1], `${key}-a`)}
          </a>
        );
      } else {
        nodes.push(full);
      }
    } else if (boldToken) {
      nodes.push(
        <strong key={key} className="font-semibold text-text-main">
          {renderInline(boldToken.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (italicToken) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(italicToken.slice(1, -1), `${key}-i`)}
        </em>
      );
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

const UNORDERED_ITEM_RE = /^\s*[-*•]\s+(.+)$/;
const ORDERED_ITEM_RE = /^\s*\d+[.)]\s+(.+)$/;
const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const HR_RE = /^\s*(?:---|\*\*\*|___)\s*$/;

function isBlockStart(line) {
  return (
    line.trim().startsWith('```') ||
    HEADING_RE.test(line) ||
    UNORDERED_ITEM_RE.test(line) ||
    ORDERED_ITEM_RE.test(line) ||
    line.trim().startsWith('>') ||
    HR_RE.test(line)
  );
}

function parseListBlock(lines, startIndex, itemRegex) {
  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const current = lines[i];
    const itemMatch = itemRegex.exec(current);

    if (itemMatch) {
      items.push(itemMatch[1]);
      i++;
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
        items[items.length - 1] += ` ${lines[i].trim()}`;
        i++;
      }
      continue;
    }

    // Bridge blank lines when the next non-blank line continues the same list
    if (!current.trim()) {
      let lookahead = i + 1;
      while (lookahead < lines.length && !lines[lookahead].trim()) {
        lookahead++;
      }
      if (lookahead < lines.length && itemRegex.test(lines[lookahead])) {
        i = lookahead;
        continue;
      }
    }
    break;
  }

  return { items, nextIndex: i };
}

/**
 * Renders structured Markdown descriptions (headings, paragraphs, bullet/numbered lists,
 * bold text, inline code, links, and fenced code blocks) using the portfolio theme tokens.
 */
export default function MarkdownContent({ content, fallback = '', className = '' }) {
  const source = (content || fallback || '').replace(/\r\n?/g, '\n').trim();
  if (!source) return null;

  const lines = source.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', content: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        content: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'quote', content: quoteLines.join('\n') });
      continue;
    }

    // Unordered or ordered list (supports loose lists separated by blank lines)
    if (UNORDERED_ITEM_RE.test(line)) {
      const { items, nextIndex } = parseListBlock(lines, i, UNORDERED_ITEM_RE);
      blocks.push({ type: 'ul', items });
      i = nextIndex;
      continue;
    }

    if (ORDERED_ITEM_RE.test(line)) {
      const { items, nextIndex } = parseListBlock(lines, i, ORDERED_ITEM_RE);
      blocks.push({ type: 'ol', items });
      i = nextIndex;
      continue;
    }

    // Paragraph (collect consecutive non-blank lines until next block)
    const paraLines = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return (
    <div className={`space-y-3.5 text-[14px] sm:text-[14.5px] text-brand-gray leading-[1.75] font-normal ${className}`}>
      {blocks.map((block, idx) => {
        const key = `md-${idx}`;

        switch (block.type) {
          case 'heading': {
            const sizeClass =
              block.level <= 2
                ? 'text-[16px] sm:text-[17px] font-bold text-text-main pt-1'
                : 'text-[14.5px] sm:text-[15px] font-bold text-text-main pt-0.5';
            return (
              <h5 key={key} className={`font-display tracking-tight ${sizeClass}`}>
                {renderInline(block.content, key)}
              </h5>
            );
          }

          case 'ul':
            return (
              <ul key={key} className="list-disc pl-5 space-y-2.5 marker:text-accent">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`} className="pl-1 leading-[1.75]">
                    {renderInline(item, `${key}-li-${itemIdx}`)}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol key={key} className="list-decimal pl-5 space-y-2.5 marker:text-accent marker:font-semibold">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`} className="pl-1 leading-[1.75]">
                    {renderInline(item, `${key}-li-${itemIdx}`)}
                  </li>
                ))}
              </ol>
            );

          case 'quote':
            return (
              <blockquote
                key={key}
                className="border-l-2 border-accent/60 pl-4 py-1 text-brand-gray/90 italic bg-accent/5 rounded-r-xl"
              >
                {renderInline(block.content, key)}
              </blockquote>
            );

          case 'code':
            return (
              <pre
                key={key}
                className="p-3.5 rounded-xl bg-brand-bg border border-brand-border/70 overflow-x-auto text-[12.5px] font-mono text-text-main leading-relaxed"
              >
                <code>{block.content}</code>
              </pre>
            );

          case 'hr':
            return <hr key={key} className="border-brand-border/60 my-2" />;

          case 'paragraph':
          default:
            return (
              <p key={key} className="leading-[1.75]">
                {block.lines.map((lineText, lineIdx) => (
                  <React.Fragment key={`${key}-l-${lineIdx}`}>
                    {lineIdx > 0 && <br />}
                    {renderInline(lineText, `${key}-l-${lineIdx}`)}
                  </React.Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
