/** Vero se un testo scritto con l'editor ha qualcosa da mostrare, e non solo paragrafi vuoti. */
export function haTesto(html?: string | null): boolean {
  if (!html) return false;
  return /<(img|hr|table|svg|video|iframe)\b/i.test(html) || html.replace(/<[^>]*>|&nbsp;/g, "").trim() !== "";
}

/** Vero se un HTML già pulito da sanitizeHtml contiene colori scelti da chi lo ha scritto. */
export function haColoriPropri(html: string): boolean {
  return /\sstyle="[^"]*\bcolor:/i.test(html);
}
