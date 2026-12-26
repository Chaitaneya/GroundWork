// Tells Bing, Yandex and a few others which pages are new or changed, so they
// come by within hours. DuckDuckGo and ChatGPT search lean on Bing. Google takes
// no such messages: it reads the sitemap you add in Search Console.
//
//   npm run announce        after a deploy that changed the text of a page

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { indexNowKey, site } from "./site.mjs";

if (!site) throw new Error("Set SITE_URL first. Search engines should only hear about the real address.");
const proof = `${site}/${indexNowKey}.txt`;
const live = await fetch(proof);
if (!live.ok || (await live.text()).trim() !== indexNowKey) throw new Error(`${proof} isn't live yet. Deploy first.`);

const sitemap = readFileSync(join(import.meta.dirname, "../dist/sitemap.xml"), "utf8");
const urlList = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(site).host, key: indexNowKey, keyLocation: proof, urlList }),
});
if (!res.ok) throw new Error(`IndexNow said ${res.status}: ${(await res.text()).slice(0, 200)}`);
console.log(`Told search engines about ${urlList.length} pages (status ${res.status}).`);
