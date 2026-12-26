// The pages you read. A guide answers one search, with things we checked: facts
// about other tools come from their own pages, on the day in pages.ts.

import type { ReactNode } from "react";
import { GUIDES } from "./pages";
import Privacy from "./Privacy";

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer nofollow" className="link">
    {children}
  </a>
);
const out = (text: string, href: string) => <Out href={href}>{text}</Out>;
const Go = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={to} className="link">
    {children}
  </a>
);

/** The first cell of a row names it. The first row names the columns. */
function Table({ rows, label }: { rows: ReactNode[][]; label: string }) {
  const [head, ...body] = rows;
  return (
    <div className="table" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((cell, i) => (
              <th key={i} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map(([first, ...rest], i) => (
            <tr key={i}>
              <th scope="row">{first}</th>
              {rest.map((cell, n) => (
                <td key={n}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const date = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const checkedOn = (path: string) => date(GUIDES.find((g) => g.path === path)!.checked!);

const TEXTS: Record<string, ReactNode> = {
  "/privacy": <Privacy />,

  "/guides": (
    <ul className="grid !list-none gap-6 !pl-0">
      {GUIDES.map((g) => (
        <li key={g.path}>
          <a href={g.path} className="group block">
            <span className="block text-heading font-semibold text-pen underline-offset-[0.18em] group-hover:underline">{g.heading}</span>
            <span className="block">{g.line}</span>
          </a>
        </li>
      ))}
    </ul>
  ),

  "/pdf-to-anki": (
    <>
      <h2>What’s on a card</h2>
      <figure className="anki">
        <div>
          <p className="font-semibold">How long does dough take to double in a fridge?</p>
        </div>
        <div>
          <p>12 to 18 hours.</p>
          <p className="mt-4 font-doc text-[0.9375rem]">
            <span className="mark">the same dough takes 12 to 18 hours</span>
          </p>
          <p className="mt-1.5 text-note text-quiet">How bread rises.pdf, page 2</p>
        </div>
        <figcaption>Front and back of a card in Anki. The yellow line is copied from the PDF.</figcaption>
      </figure>
      <p>The AI has to copy the words that prove each answer. Our code looks for those words in your PDF, and throws the card away if they aren’t there.</p>

      <h2>Get the deck into Anki</h2>
      <ol>
        <li>Make the cards, press Export and choose “Anki deck”.</li>
        <li>On a computer, double-click the file. On Android, open it and AnkiDroid asks if you want to import it. On an iPhone, tap the file and open it in AnkiMobile.</li>
        <li>The new deck has the name of your PDF.</li>
      </ol>
      <p>We imported it into Anki 26.11, 24.11, 23.10 and 2.1.66. If you open the same file twice, Anki skips the cards it has.</p>

      <h2>What other free tools give you</h2>
      <Table
        label="Free PDF to Anki tools compared"
        rows={[
          ["Tool", "Account", "What’s free", "Anki file"],
          ["GroundWork", "No", "2 decks of 10 cards a day. With a free OpenRouter sign-in, 50 requests a day", "Yes"],
          [out("StudyCards AI", "https://studycardsai.com/tools/pdf-to-anki-converter"), "Yes", "One deck", "Yes"],
          [out("Scholarly", "https://scholarly.so/tools/pdf-to-anki-cards"), "Yes", "One deck from up to 32 pages", "Yes, once"],
          [out("Flashcards World", "https://flashcards.world/pdf-to-flashcards/"), "Yes", "3 decks of 10 cards a day", "Not mentioned"],
          [out("PanQuiz", "https://panquiz.com/en/tools/pdf-to-flashcards/"), "No", "10 cards from up to 5 pages", "No"],
          [out("Otio", "https://otio.ai/tools/pdf-to-flashcards"), "Not for the first file", "One PDF of up to 100 pages", "No, text to copy"],
        ]}
      />
      <p className="small">From each tool’s own page, {checkedOn("/pdf-to-anki")}. Limits change, so look before you plan around them.</p>

      <h2>Before you trust a card</h2>
      <p>The question and the answer are the AI’s words, and it can misread a line. If a card looks odd, read the yellow part. Scanned pages don’t work here, because they’re pictures of text.</p>
      <p>Pick the pages you’re studying. Ten cards on one chapter teach you more than ten on a whole book.</p>
    </>
  ),

  "/notebooklm-to-anki": (
    <>
      <p>
        Google now calls NotebookLM “Gemini Notebook”. The flashcards work the same way, and <Out href="https://support.google.com/gemininotebook/answer/16958963">Google’s help page</Out> lists a download for them.
      </p>
      <h2>Save the cards</h2>
      <ol>
        <li>Open your notebook and pick the flashcards in the Studio panel.</li>
        <li>Download them. You get a CSV file, which is a plain table with a question and an answer on each line.</li>
      </ol>
      <h2>Open them in Anki</h2>
      <ol>
        <li>On your computer, open Anki and choose File, then Import. Pick the CSV file.</li>
        <li>Anki finds the commas by itself and suggests the Basic note type. Choose the deck you want.</li>
        <li>Look at the preview. The question belongs in Front and the answer in Back. Then press Import.</li>
      </ol>
      <p>On an iPhone, you can also tap the file in Files and open it in AnkiMobile. If you study on Android, import on a computer and sync.</p>
      <h2>If it goes wrong</h2>
      <p>Everything in one column? Set the field separator to Comma. Question and answer swapped? Change the two fields under “Field mapping”.</p>
      <p>Quizzes are another matter. Google’s page lists no download for them.</p>
      <p className="small">Checked on {checkedOn("/notebooklm-to-anki")}. We have no connection to Google.</p>
      <h2>Or start from the PDF</h2>
      <p>
        If your notebook came from a PDF, open that PDF here. You get an Anki deck in one step, and each card shows the line that proves its answer. <Go to="/pdf-to-anki">See what a card looks like</Go>.
      </p>
    </>
  ),

  "/pdf-to-quizlet": (
    <>
      <h2>In four steps</h2>
      <ol>
        <li>Choose your PDF above, pick the pages and press “Make flashcards”.</li>
        <li>Press Export, then “Copy for Quizlet”.</li>
        <li>On quizlet.com, choose Create, then Flashcard set, then Import.</li>
        <li>Paste. Keep a tab between term and definition and a new line between cards, and press Import.</li>
      </ol>
      <p>
        That’s the format <Out href="https://help.quizlet.com/hc/en-us/articles/360029977151-Creating-sets-by-importing-content">Quizlet asks for</Out>. The question becomes the term, and the answer becomes the definition.
      </p>
      <h2>What gets lost</h2>
      <p>
        Here, each card links to the line it came from. Quizlet has no place for that, so check the cards before you copy them. An <Go to="/pdf-to-anki">Anki deck</Go> keeps the line and the page number.
      </p>
      <h2>What it costs</h2>
      <p>You get two free sets a day here without an account, with 10 cards each. Sign in with OpenRouter, also free, and you can make sets of 20 or 40. Quizlet needs its own account.</p>
      <p className="small">Checked on {checkedOn("/pdf-to-quizlet")}. We have no connection to Quizlet.</p>
    </>
  ),

  "/chatpdf-alternative": (
    <>
      <Table
        label="GroundWork and ChatPDF compared"
        rows={[
          ["", "GroundWork", "ChatPDF"],
          ["Free", "2 questions, decks or quizzes a day. With a free OpenRouter sign-in, 50 requests a day", "2 documents a day"],
          ["Account", "Not needed", "Not needed to start"],
          ["Your file", "Your browser opens it. The AI gets the text it needs", "Uploaded and stored encrypted. You can delete it"],
          ["Checking an answer", "The line is marked in your PDF, and code checks that the words are there", "Citations that link to the PDF"],
          ["Your own AI key", "Yes", "Not mentioned"],
          ["Flashcards", "Yes, with an Anki file", "Yes"],
          ["Several files in one chat", "No", "Yes, with an account"],
          ["Word and PowerPoint", "No", "Yes"],
          ["Code", out("On GitHub", "https://github.com/Chaitaneya/GroundWork"), "Not public"],
        ]}
      />
      <h2>When ChatPDF fits better</h2>
      <p>ChatPDF can ask several files at once, keep your chats and open Word and PowerPoint files. GroundWork does none of those.</p>
      <h2>When GroundWork fits better</h2>
      <p>
        Come here if you’d rather keep the file on your device, want to see the line behind an answer, or have <Go to="/chat-with-pdf-own-api-key">your own AI key</Go>. The PDF tool forgets your file when you close the tab.
      </p>
      <p className="small">
        ChatPDF’s side comes from <Out href="https://www.chatpdf.com/">its own site</Out>, {checkedOn("/chatpdf-alternative")}. We make GroundWork and have no connection to ChatPDF.
      </p>
    </>
  ),

  "/chat-with-pdf-own-api-key": (
    <>
      <h2>Connect a key</h2>
      <ol>
        <li>Press “Sign in” at the top of this page.</li>
        <li>OpenRouter takes one click, and you never see a key. For another company, choose “Use an AI key” and paste yours.</li>
        <li>Open a PDF and ask. Your browser talks to that company and skips our server.</li>
      </ol>
      <h2>Which company</h2>
      <Table
        label="AI companies whose keys work"
        rows={[
          ["Company", "Free plan", "Good for"],
          [out("OpenRouter", "https://openrouter.ai/keys"), "50 requests a day on its free models", "Long PDFs, flashcards, quizzes"],
          [out("Groq", "https://console.groq.com/docs/rate-limits"), "100 requests a day and 8,000 tokens a minute for each model", "Fast answers to single questions"],
          [out("Google Gemini", "https://ai.google.dev/gemini-api/docs/rate-limits"), "Yes. AI Studio shows your limit", "Long PDFs"],
          ["OpenAI, DeepSeek, xAI", "No, you pay for what you use", "Their own models"],
        ]}
      />
      <p>A book page is about 700 tokens. If a free model is full, GroundWork asks another one and tells you which one answered.</p>
      <h2>Where the key goes</h2>
      <p>Your browser keeps it on your device and sends it only to the company it belongs to. “Sign out” deletes it. On a shared computer, untick “Keep me signed in”, and the key goes when you close the tab.</p>
      <p>
        The browser refuses to connect this page to any other address, so a PDF with hidden instructions can’t send your key away. The code is <Out href="https://github.com/Chaitaneya/GroundWork">on GitHub</Out>.
      </p>
      <p className="small">Limits checked on {checkedOn("/chat-with-pdf-own-api-key")}.</p>
    </>
  ),
};

export const articleFor = (path: string): ReactNode => TEXTS[path] ?? null;
