import { A, Facts, Headline, L, Lead, OpenPdf, P, Promise, REPO_URL, Sheet, Steps, Text, Title } from "./parts";
import type { PageInfo } from "./types";
import { Allowance, Checks, Crossing, FiveHundredPages, ToolLinks } from "./visuals";

export const home: PageInfo = {
  path: "/",
  menu: "Chat with a PDF",
  mode: "ask",
  title: "Chat With a PDF Free, No Sign-Up | GroundWork",
  description: "Open a PDF and ask it a question. Each answer links to the line it came from. No account needed, and your file stays on your device.",
  asks: [
    {
      q: "What does this do?",
      a: "You ask your PDF a question. It answers, and it shows you the line the answer came from. [[p1|line it came from]]",
    },
    {
      q: "Is it free?",
      a: "Yes. You get two questions a day without setting anything up. [[p3|You get two questions a day on us]] After that, a free key gives you 50 or more requests a day. [[p3|a free one gives you 50 or more requests a day]]",
    },
    {
      q: "Where does my file go?",
      a: "It stays with you. Your browser opens the PDF and searches it, so we never receive the file. [[p4|We never receive the file]]",
    },
    {
      q: "What if the AI is wrong?",
      a: "It happens. Code checks each quote against your PDF, so a made-up one gets caught. [[p5|code checks each one against your PDF]] It can’t tell if the AI understood the line, so read it yourself. [[p5|It can’t prove the AI understood them]]",
    },
    {
      q: "Do scans work?",
      a: "Not yet. A scan is a picture of a page, so there’s no text to search. [[p7|Scans don’t work yet]]",
    },
    {
      q: "Who made this?",
      a: "One student, and the code is public. [[p7|One student, Chaitanya Pareek, builds GroundWork]]",
    },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Ask your PDF. </span>
          <span>
            See the <Promise>line</Promise>{" "}
          </span>
          <span>
            <Promise delay={260}>it came from.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)]">
          <Lead>Open a file and start asking. It’s free, and you don’t need an account.</Lead>
        </div>
        <OpenPdf />
      </Sheet>

      <Sheet n={2}>
        <Title>We hid one sentence on page 377 of 500. It found the line.</Title>
        <div className="mt-10 grid items-start gap-x-12 gap-y-10 @3xl:grid-cols-[1fr_1.15fr]">
          <FiveHundredPages />
          <Steps
            items={[
              ["Open", <L k="open">The browser read all 500 pages on the device in 0.6 seconds.</L>],
              [
                "Ask",
                <>
                  We typed “How much was the lighthouse keeper paid?” <L k="search">Search found the one passage that matched and sent it to the AI.</L>
                </>,
              ],
              [
                "Check",
                <>
                  The AI answered “412 pounds” and quoted its source. <L k="check">Code looked for that quote in the PDF, found it on page 377 and marked it.</L>
                </>,
              ],
            ]}
          />
        </div>
        <P className="mt-10 text-note text-quiet">
          Timed on an Apple M5. The search runs as a test in <A href={REPO_URL}>our code</A>, so you can repeat it.
        </P>
      </Sheet>

      <Sheet n={3}>
        <Title>Two free questions a day. Fifty more with a free key.</Title>
        <div className="mt-10">
          <Allowance
            rows={[
              { name: "On us", count: 2, text: <L k="free">You get two questions a day on us, with nothing to set up.</L> },
              {
                name: "Your free key",
                count: 50,
                text: (
                  <>
                    Then you connect a key from an AI company, and <L k="key">a free one gives you 50 or more requests a day.</L> <A href="/free-ai-key">Compare the free keys</A>
                  </>
                ),
              },
              { name: "Your paid key", count: 90, open: true, text: <L k="paid">You pay the AI company for what you use. We add nothing on top.</L> },
            ]}
          />
        </div>
      </Sheet>

      <Sheet n={4}>
        <Title>Your file stays on your device. The AI sees what it needs.</Title>
        <div className="mt-10">
          <Crossing />
        </div>
        <Text className="mt-9">
          <P>
            <L k="device">Your browser opens the PDF and searches it. We never receive the file.</L>
          </P>
          <P>
            On a free question, the AI gets the passages that match. <L k="server">They pass through our server to an AI on Cloudflare or Groq, and we don’t store them.</L>
          </P>
          <P>
            On your own key, <L k="direct">your browser talks to the AI company and skips our server.</L> A short PDF may go to them whole, so the AI can read all of it. The <A href="/privacy">privacy page</A> lists what we keep.
          </P>
        </Text>
      </Sheet>

      <Sheet n={5}>
        <Title>When the AI makes up a quote, you see it.</Title>
        <Text className="mt-6">
          <P>
            AI models misread pages, and sometimes they invent a quote. So <L k="caught">code checks each one against your PDF</L> and tells you what it found.
          </P>
        </Text>
        <div className="mt-9">
          <Checks
            rows={[
              {
                quoted: "Yeast dies at about 60 degrees",
                page: "Yeast dies at about 60 degrees, so never mix it with water that is too hot to touch.",
                result: <span className="chip">p. 2</span>,
                meaning: "The words are on that page.",
              },
              {
                quoted: "the slow rise builds more flavor",
                page: "In a fridge at 4 degrees the same dough takes 12 to 18 hours, and the slow rise builds more flavour.",
                result: <span className="chip close">p. 2, close match</span>,
                meaning: "The AI changed a word. You get the nearest line.",
              },
              {
                quoted: "Yeast dies at about 80 degrees",
                page: "Yeast dies at about 60 degrees, so never mix it with water that is too hot to touch.",
                result: <span className="chip-missing">not in your PDF</span>,
                meaning: "The AI got it wrong, and you know.",
              },
            ]}
          />
        </div>
        <Text className="mt-8">
          <P>
            The check proves the words are in your PDF. <L k="limits">It can’t prove the AI understood them, so read the marked line.</L>
          </P>
        </Text>
      </Sheet>

      <Sheet n={6}>
        <Title>Then study from the same file.</Title>
        <div className="mt-10">
          <ToolLinks
            items={[
              { href: "/pdf-summarizer", art: "summary", name: "Summary", text: "The main points, each with its page." },
              { href: "/pdf-to-flashcards", art: "cards", name: "Flashcards", text: "Up to 40 cards. Study here or in Anki." },
              { href: "/pdf-to-quiz", art: "quiz", name: "Quiz", text: "Four options, and the line that settles it." },
            ]}
          />
        </div>
      </Sheet>

      <Sheet n={7}>
        <Title>Try it on something you already know the answer to.</Title>
        <div className="mt-10">
          <Facts
            items={[
              ["PDFs that work", <>If you can select a sentence in your PDF reader, GroundWork can read it.</>],
              ["Scans", <><L k="scans">Scans don’t work yet.</L> A scan is a picture of a page, so there’s no text to search.</>],
              ["Long files", <>We set no page limit. Search picks the pages that matter, so a textbook works like a leaflet.</>],
              [
                "Who makes it",
                <>
                  <L k="maker">One student, Chaitanya Pareek, builds GroundWork.</L> The <A href={REPO_URL}>code is public</A>, so you can read how the check works.
                </>,
              ],
            ]}
          />
        </div>
        <label htmlFor="pdf-file" data-open className="btn btn-primary btn-lg mt-11 max-sm:w-full">
          Choose a PDF
        </label>
      </Sheet>
    </>
  ),
};
