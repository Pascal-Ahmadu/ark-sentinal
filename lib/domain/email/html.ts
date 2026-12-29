/**
 * HTML → plain text for extraction. Line-breaking tags become newlines so
 * "Label: value" pairs stay on their own lines, then entities are decoded
 * and whitespace is tidied. Deliberately simple: the same regexes run on
 * every bank's HTML and the text branch is the same parser.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\s*\/\s*(p|div|tr|li|h[1-6]|table)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Text as the extractor should see it: HTML stripped when the content type says so, else trimmed. */
export function bodyToText(body: string, contentType: string): string {
  const looksHtml = /text\/html/i.test(contentType) || /<\s*(html|body|div|br)\b/i.test(body);
  return looksHtml ? htmlToText(body) : body.replace(/\r\n/g, '\n').trim();
}
