type SiteUrl = {
  url: string;
  lastModified?: Date;
};

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

export const renderUrlSetXml = (urls: SiteUrl[], cacheControl = 'public, s-maxage=3600, stale-while-revalidate=86400') => {
  const unique = new Map<string, SiteUrl>();
  for (const entry of urls) {
    const previous = unique.get(entry.url);
    if (!previous || (entry.lastModified?.getTime() ?? -Infinity) > (previous.lastModified?.getTime() ?? -Infinity)) {
      unique.set(entry.url, entry);
    }
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...unique.values()]
  .map((entry) => {
    const lastmod = entry.lastModified ? `\n    <lastmod>${entry.lastModified.toISOString()}</lastmod>` : '';
    return `  <url>
    <loc>${escapeXml(entry.url)}</loc>${lastmod}
  </url>`;
  })
  .join("\n")}
</urlset>`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": cacheControl,
    },
  });
};
