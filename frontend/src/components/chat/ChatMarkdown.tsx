import React from 'react';

/** Parse **bold**, *italic*, and `code` spans safely into React elements. */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i} className="font-semibold">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={i} className="italic opacity-90">{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="px-1 py-0.5 rounded bg-app-surface/70 border border-border-subtle font-mono text-[11px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export const ChatMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-2.5 border-border-subtle" />);
      i += 1;
      continue;
    }

    // Headings (### or ####)
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const cls =
        level <= 3
          ? 'text-sm font-semibold text-text-primary mt-1.5 mb-1'
          : 'text-xs font-semibold text-text-primary mt-2 mb-1';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(hMatch[2])}
        </div>
      );
      i += 1;
      continue;
    }

    // Markdown pipe table
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-btn border border-border-subtle bg-app-surface">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead className="bg-app-subtle/70 border-b border-border-subtle text-text-secondary font-medium">
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci} className="px-2.5 py-1.5 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-text-primary">
              {rows.map((r, ri) => (
                <tr key={ri} className="hover:bg-app-subtle/40">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 align-top">
                      {renderInline(r[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquotes (consecutive > lines)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <div
          key={`q-${i}`}
          className="my-2 border-l-2 border-accent/60 bg-app-surface/70 rounded-r-btn px-2.5 py-1.5 space-y-0.5 text-[11px] text-text-secondary"
        >
          {quoteLines.map((ql, qi) => (
            <div key={qi}>{renderInline(ql)}</div>
          ))}
        </div>
      );
      continue;
    }

    // Bullet / numbered lists
    if (/^(?:•|-|\*|\d+\.)\s+/.test(trimmed)) {
      const items: { marker: string; body: string }[] = [];
      while (i < lines.length && /^(?:•|-|\*|\d+\.)\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^((?:•|-|\*|\d+\.))\s+(.*)$/);
        if (m) {
          items.push({ marker: m[1], body: m[2] });
        }
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-1">
          {items.map((it, idx) => (
            <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
              <span className="shrink-0 font-semibold text-accent/90">
                {/^\d/.test(it.marker) ? it.marker : '•'}
              </span>
              <span className="flex-1">{renderInline(it.body)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Standard paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^-{3,}$/.test(lines[i].trim()) &&
      !/^(?:•|-|\*|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    // A line that starts like a heading or table but matched neither block above
    // (e.g. "#1 tip", "##### Notes", a lone "|") must still be consumed as text,
    // otherwise `i` never advances and the outer loop spins forever.
    if (paraLines.length === 0) {
      paraLines.push(trimmed);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-1 leading-relaxed">
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-0.5 break-words">{blocks}</div>;
};
