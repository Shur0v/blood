export const asciiLocationSlug = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

// Keep existing public URLs intact. A name written entirely in another script
// must still resolve on both the server and browser, including after a refresh.
export const toLocationSlug = (value: string): string => {
  const slug = asciiLocationSlug(value);
  if (slug || !/\p{L}/u.test(value)) return slug;
  if (value.trim() === 'চন্দনীমহল') return 'chandanimahal-bn';
  const bytes = new TextEncoder().encode(value.trim().toLowerCase().normalize('NFC'));
  return 'local-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

export const fromLocationSlug = (value: string): string =>
  value
    .split("-")
    .filter(Boolean)
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");

