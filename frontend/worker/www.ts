// www.yoursite.com sends you to yoursite.com, for good. Search engines then see
// one site instead of two copies. Deploy it once:
//   npx wrangler deploy -c wrangler.www.jsonc --domain www.yoursite.com

export default {
  fetch(request): Response {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = url.hostname.replace(/^www\./, "");
    return Response.redirect(url.href, 301);
  },
} satisfies ExportedHandler;
