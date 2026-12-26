import type { ReactNode } from "react";

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="link">
    {children}
  </a>
);

/** The one page you read. Short, because each line has to be true. */
export default function Privacy() {
  return (
    <div className="mt-9 space-y-8 text-body [&_h2]:mb-1.5 [&_h2]:text-heading [&_h2]:font-semibold">
      <section>
        <h2>Your PDF</h2>
        <p>Your browser opens the file and searches it on your device. Close the tab, and GroundWork forgets it.</p>
      </section>
      <section>
        <h2>Your questions</h2>
        <p>
          For a free question, our server gets your question and the passages that match. For a free summary, deck or quiz, it gets the text of the pages it reads. It passes them to Gemma, an AI model on Cloudflare, or to Groq if Gemma is slow or used up. We don’t store any of it.{" "}
          <A href="https://developers.cloudflare.com/workers-ai/platform/data-usage/">Cloudflare says</A> it doesn’t train AI on this text or keep it. <A href="https://console.groq.com/docs/your-data">Groq says</A> it doesn’t keep it by default.
        </p>
        <p className="mt-3">Once you sign in with OpenRouter or use your own key, your browser talks to that company and skips our server. Its privacy policy applies. A short PDF may go to it whole.</p>
      </section>
      <section>
        <h2>Your sign-in</h2>
        <p>The key from OpenRouter, or the one you paste, stays in your browser. It goes only to the AI company it belongs to. “Sign out” deletes it.</p>
      </section>
      <section>
        <h2>What we count</h2>
        <p>
          To share the free questions fairly, we count how many each network uses in a day. We scramble the network address with a secret that changes every day, and delete old counts. Cloudflare hosts the site under its own <A href="https://www.cloudflare.com/privacypolicy/">privacy policy</A>.
        </p>
      </section>
      <section>
        <h2>Cookies and accounts</h2>
        <p>The PDF tool sets no cookies, shows no ads and runs no trackers. If you make a study library account, we store your email and the files you save there, and delete them when you delete the account.</p>
      </section>
    </div>
  );
}
