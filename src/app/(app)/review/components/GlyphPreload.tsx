/**
 * Renders the Japanese glyphs of the next few cards off screen, so the browser
 * fetches their font slices before the card is shown.
 *
 * Noto Sans JP is split into many unicode-range slices, and only the Latin
 * slice is preloaded. Without this, a kanji glyph is fetched on demand and the
 * next card pops in late.
 *
 * The node is moved off screen with position instead of `display: none` or
 * `visibility: hidden`, because browsers skip font loading for hidden text.
 */
export function GlyphPreload({ chars }: { chars: string[] }) {
  const unique = [...new Set(chars.join(""))].join("");
  if (!unique) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none fixed left-[-9999px] top-0 select-none font-jp font-bold"
    >
      {unique}
    </span>
  );
}

/** The Japanese text that a card shows, for the preloader. */
export function cardGlyphs(card: {
  character?: string | null;
  word?: string | null;
  reading?: string | null;
}): string[] {
  return [card.character, card.word, card.reading].filter(
    (part): part is string => Boolean(part)
  );
}
