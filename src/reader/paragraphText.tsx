import type { MouseEvent } from 'react';

import { linkifyParagraph } from '../../lib/readerProse';

// Paragraph text with its links live. A body written in Markdown is read as prose: emphasis
// and code marks come off, while a link keeps its address. The tap is kept from the paragraph
// underneath, so following a link does not also start read-aloud from that paragraph.
export function renderParagraphText(
  paragraph: string,
  onExternalClick: (event: MouseEvent<HTMLAnchorElement>, url?: string | null) => boolean,
) {
  const tokens = linkifyParagraph(paragraph);
  if (tokens.length === 1 && !tokens[0].href) return tokens[0].text;
  return tokens.map((token, index) =>
    token.href ? (
      <a
        key={index}
        href={token.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={event => {
          event.stopPropagation();
          onExternalClick(event, token.href);
        }}
        className="reader-inline-link break-words"
        title={`Open ${token.href}`}
      >{token.text}</a>
    ) : (
      <span key={index}>{token.text}</span>
    ),
  );
}
