// Lowercase, without accents or punctuation, so "Beyoncé" and "beyonce" match.
export function plain(text: string): string {
  const lower = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const words = lower.replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words || lower.trim();
}

// Drops endings such as "(feat. ...)" or "- 2009 Remaster", so other releases still count.
export function plainTitle(title: string): string {
  return plain(title.replace(/(?<=\S)\s*[([].*$|\s+-\s.*$/, ""));
}
