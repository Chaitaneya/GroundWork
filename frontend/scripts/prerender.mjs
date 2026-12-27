// Last step of the build. Writes one finished HTML file per public page, so
// search engines and slow phones get the text without running any JavaScript.
//
//   SITE_URL=https://example.com npm run build
//
// Without SITE_URL the site works, but has no sitemap and no canonical links.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONNECT_POLICY, pages, TOOL_HEADERS, UNTOUCHED } from "../node_modules/.tmp/render/render.js";
import { env, indexNowKey, site } from "./site.mjs";

const dist = join(import.meta.dirname, "../dist");
const template = readFileSync(join(dist, "index.html"), "utf8");
const HEAD = "<!--page-head-->";
const BODY = "<!--page-body-->";
for (const mark of [HEAD, BODY]) {
  if (template.split(mark).length !== 2) throw new Error(`index.html needs exactly one ${mark}`);
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// The fonts of the first screen: one for the page, one for the three signs.
// Preloading them avoids a late text swap.
const files = readdirSync(join(dist, "assets"));
const fonts = ["schibsted-grotesk-latin-wght-normal", "groundwork-pen"].map((name) => {
  const found = files.filter((f) => f.startsWith(`${name}-`) && f.endsWith(".woff2"));
  if (found.length !== 1) throw new Error(`Expected 1 file for ${name}, found ${found.length}`);
  return found[0];
});
const preload = fonts.map((f) => `<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin />`);

// Chrome builds the next page while you hover its link, so it opens at once.
const PUBLIC = pages.map((p) => p.path);
const speculation = JSON.stringify({ prerender: [{ where: { and: [{ href_matches: PUBLIC }, { not: { selector_matches: "[aria-current]" } }] }, eagerness: "moderate" }] });

const REPO = "https://github.com/Chaitaneya/GroundWork";

/** The same facts as on the page, in the form search engines read. */
function facts(page, url) {
  const maker = { "@type": "Organization", "@id": `${site}/#org`, name: "GroundWork", url: `${site}/`, logo: `${site}/icon-512.png`, sameAs: [REPO] };
  const tool = {
    "@type": "WebApplication",
    name: "GroundWork",
    description: page.description,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    ...(site && { url, publisher: { "@id": `${site}/#org` } }),
  };
  if (!site) return page.isTool ? [tool] : [];
  const trail = [["GroundWork", "/"], ...(page.checked ? [["Guides", "/guides"]] : []), [page.heading, page.path]];
  const crumbs = { "@type": "BreadcrumbList", itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: site + path })) };
  if (page.path === "/") {
    // The name Google shows above the link comes from here.
    const website = { "@type": "WebSite", name: "GroundWork", alternateName: ["GroundWork PDF", new URL(site).hostname], url: `${site}/`, publisher: { "@id": `${site}/#org` } };
    return [website, maker, tool];
  }
  if (page.isTool) return [tool, crumbs];
  if (!page.checked) return [crumbs];
  const article = { "@type": "Article", headline: page.heading, description: page.description, dateModified: page.checked, image: site + picture(page), mainEntityOfPage: url, author: { "@id": `${site}/#org` }, publisher: { "@id": `${site}/#org` } };
  return [article, maker, crumbs];
}

const picture = (page) => `/og${page.picture ? `-${page.picture}` : ""}.png`;

function head(page) {
  const url = site + page.path;
  const tags = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    ...preload,
    `<script type="speculationrules">${speculation}</script>`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="GroundWork" />`,
    `<meta property="og:title" content="${esc(page.title.replace(" | GroundWork", ""))}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  if (site) {
    tags.push(
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${site}${picture(page)}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta name="robots" content="max-image-preview:large" />`,
    );
  }
  const graph = facts(page, url);
  if (graph.length) tags.push(`<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`);
  return tags.join("\n    ");
}

const write = (file, text) => writeFileSync(join(dist, file), text);
const fill = (headHtml, bodyHtml) => template.replace(HEAD, () => headHtml).replace(BODY, () => bodyHtml);

for (const page of pages) {
  write(page.path === "/" ? "index.html" : `${page.path.slice(1)}.html`, fill(head(page), page.html));
}
// Empty shells for pages that only make sense with JavaScript running.
const shell = (title, more = "") => fill(`<title>${title}</title>\n    <meta name="robots" content="noindex" />${more}`, "");
// The library may talk to its own backend and Google sign-in, and nobody else.
const api = env.VITE_API_URL || "http://127.0.0.1:8000";
const policy = `connect-src 'self' ${new URL(api).origin} https://accounts.google.com/gsi/`;
write("app.html", shell("GroundWork library", `\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`));
write("connect.html", shell("Sign in with OpenRouter | GroundWork"));

write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /api/\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ""}`);
if (site) {
  const urls = pages.map((p) => `  <url><loc>${site}${p.path}</loc>${p.checked ? `<lastmod>${p.checked}</lastmod>` : ""}</url>`).join("\n");
  write(`${indexNowKey}.txt`, indexNowKey);
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
} else {
  console.warn("SITE_URL is not set: no canonical links and no sitemap. Set it for the live build.");
}

// www only sends people to the plain address. See wrangler.www.jsonc.
if (site) {
  const www = join(import.meta.dirname, "../dist-www");
  mkdirSync(www, { recursive: true });
  writeFileSync(join(www, "_redirects"), `/* ${site}/:splat 301\n`);
}

// A copy on Cloudflare's free workers.dev address stays out of search engines. They
// should only know the real one.
const hidden = site.endsWith(".workers.dev") ? "" : "\nhttps://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: noindex\n";
const rules = Object.entries(TOOL_HEADERS).map(([k, v]) => `  ${k}: ${v}`).join("\n");
write("_headers", `/*\n${rules}\n\n/connect\n  Content-Security-Policy: ${CONNECT_POLICY}\n  Cache-Control: ${UNTOUCHED}\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/pdfjs/*\n  Cache-Control: public, max-age=604800\n${hidden}`);
console.log(`Wrote ${pages.length} pages: ${pages.map((p) => p.path).join(" ")}`);
