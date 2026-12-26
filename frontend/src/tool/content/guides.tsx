import type { ReactNode } from "react";
import { A, Headline, L, Lead, OpenPdf, P, Promise, Sheet, Steps, Text, Title } from "./parts";
import type { PageInfo } from "./types";
import { Intervals } from "./visuals";

const Row = ({ name, limit, use, text }: { name: string; limit: ReactNode; use: string; text: ReactNode }) => (
  <tr className="border-b border-line align-top max-sm:grid max-sm:gap-2 max-sm:py-5">
    <th scope="row" className="py-4 pr-5 text-left font-semibold text-ink max-sm:p-0 max-sm:text-heading">{name}</th>
    <td className="py-4 pr-5 max-sm:p-0">{limit}</td>
    <td className="py-4 pr-5 max-sm:p-0">{use}</td>
    <td className="py-4 max-sm:p-0">{text}</td>
  </tr>
);

export const keys: PageInfo = {
  path: "/free-ai-key",
  menu: "Free AI keys",
  title: "Free AI API Keys: Groq, OpenRouter, Gemini | GroundWork",
  description: "Get a free AI API key. Compare the daily limits of Groq, OpenRouter and Google Gemini, and what each company does with your text.",
  asks: [
    {
      q: "Which one should I pick?",
      a: "OpenRouter. It takes a long PDF in one go, and you connect it with one button. [[p2|Start with OpenRouter]]",
    },
    {
      q: "How many questions do I get?",
      a: "OpenRouter gives you 50 requests a day. [[p2|50 requests a day, 20 a minute]] Groq gives you 100, but only a few pages of text fit in a minute. [[p2|100 requests a day and 8,000 tokens a minute per model]]",
    },
    {
      q: "Do they train on my text?",
      a: "Some free models on OpenRouter may, and you can block those in your settings there. [[p2|Some free models may train on it]] Groq doesn’t keep your text by default. [[p2|Not kept by default]]",
    },
    {
      q: "Is my key safe here?",
      a: "The key stays in your browser and goes only to the company it belongs to. [[p5|GroundWork keeps the key in your browser and sends it only to the AI company you picked]]",
    },
    {
      q: "What is a key?",
      a: "A long password that lets an app use an AI model on your account. [[p1|A key is a long password]]",
    },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Three companies </span>
          <span>will give you </span>
          <span>
            <Promise delay={260}>a free AI key.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)] max-w-[40ch] text-lead">
          <L k="what">A key is a long password that lets an app use an AI model on your account.</L> Connect one, and GroundWork answers on it.
        </div>
        <OpenPdf note="Open a PDF first, then click “Add your key”." />
      </Sheet>
      <Sheet n={2}>
        <Title>Which one to pick.</Title>
        <Text className="mt-7">
          <P>
            <L k="pick">Start with OpenRouter.</L> It takes a long PDF in one go, and there’s no key to copy.
          </P>
        </Text>
        <table className="mt-8 w-full border-collapse text-ui max-sm:block">
          <thead className="max-sm:sr-only">
            <tr className="border-b border-ink/25 text-left text-note text-quiet">
              <th scope="col" className="w-[19%] pb-2.5 pr-5 font-medium">Company</th>
              <th scope="col" className="w-[27%] pb-2.5 pr-5 font-medium">Free limit</th>
              <th scope="col" className="w-[22%] pb-2.5 pr-5 font-medium">Good for</th>
              <th scope="col" className="pb-2.5 font-medium">Your text</th>
            </tr>
          </thead>
          <tbody className="max-sm:block">
            <Row name="OpenRouter" limit={<L k="or-limit">50 requests a day, 20 a minute</L>} use="Long PDFs, summaries, flashcards" text={<><L k="or-train">Some free models may train on it.</L> You can block those in your OpenRouter settings.</>} />
            <Row name="Groq" limit={<L k="groq-limit">100 requests a day and 8,000 tokens a minute per model</L>} use="Fast answers to single questions" text={<L k="groq-text">Not kept by default.</L>} />
            <Row name="Google Gemini" limit="Shown in your AI Studio account" use="Long PDFs" text="Google may use it to improve its products, and people may read it." />
          </tbody>
        </table>
        <P className="mt-6 max-w-[68ch] text-note text-quiet">
          Checked on 26 December 2026. A token is about four letters, and a book page is about 700 tokens. Companies change these limits, so look at{" "}
          <A href="https://openrouter.ai/pricing">OpenRouter</A>, <A href="https://console.groq.com/docs/rate-limits">Groq</A> and <A href="https://ai.google.dev/gemini-api/docs/rate-limits">Gemini</A> before you plan around them.
        </P>
      </Sheet>
      <Sheet n={3}>
        <Title>Connect OpenRouter with one button.</Title>
        <div className="mt-8">
          <Steps
            items={[
              ["Open a PDF on GroundWork", "Then click “Add your key”."],
              ["Click “Connect OpenRouter”", "A window opens. Sign in or make an account."],
              ["Approve", "The window closes and you can ask questions. You never see or copy a key."],
            ]}
          />
        </div>
      </Sheet>
      <Sheet n={4}>
        <Title>Or paste a Groq key.</Title>
        <div className="mt-8">
          <Steps
            items={[
              ["Open the Groq console", <>Sign in at <A href="https://console.groq.com/keys">console.groq.com/keys</A>.</>],
              ["Create a key", "Give it a name you’ll recognize, such as GroundWork, and copy it."],
              ["Paste it", "On GroundWork, click “Add your key” and paste it into the box."],
            ]}
          />
        </div>
      </Sheet>
      <Sheet n={5}>
        <Title>Treat a key like a password.</Title>
        <Text className="mt-7">
          <P>
            Anyone who has your key can use up your limit, or your money if it’s a paid key. <L k="safe">GroundWork keeps the key in your browser and sends it only to the AI company you picked.</L>
          </P>
          <P>On a shared computer, leave “Remember it on this device” off. The key then goes away when you close the tab.</P>
          <P>If you think someone copied your key, delete it on the company’s site and make a new one.</P>
        </Text>
      </Sheet>
    </>
  ),
};

export const privacy: PageInfo = {
  path: "/privacy",
  menu: "Privacy",
  title: "Privacy: What GroundWork Keeps | GroundWork",
  description: "Your PDF stays on your device. Read what we send to AI companies, the one number our server keeps, and what stays in your browser.",
  asks: [
    { q: "Do you keep my PDF?", a: "No. Your browser opens the file and we never receive it. [[p2|We never receive it]]" },
    {
      q: "Who sees my questions?",
      a: "On a free question, our server passes it to an AI on Cloudflare or Groq and doesn’t store it. [[p3|We don’t store the question, the passages or the answer]] On your own key, only the AI company you picked. [[p3|your browser sends them straight to the company you picked]]",
    },
    { q: "What’s the one number?", a: "A count of the free questions your network used today. [[p5|we count how many each network uses in a day]]" },
    { q: "Do you use cookies?", a: "The PDF tool sets none, and it runs no ads or trackers. [[p6|The PDF tool sets no cookies, shows no ads and runs no trackers]]" },
    { q: "Where’s my key?", a: "In your browser. It goes only to the AI company it belongs to. [[p4|The key sits in your browser’s storage]]" },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Your PDF </span>
          <span>stays with you. </span>
          <span>We keep </span>
          <span>
            <Promise delay={120}>one number.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)]">
          <Lead>It’s how many free questions your network has used today.</Lead>
        </div>
      </Sheet>
      <Sheet n={2}>
        <Title>Your PDF</Title>
        <Text className="mt-6">
          <P>
            Your browser opens and reads the file on your device. <L k="pdf">We never receive it.</L> Close the tab, and GroundWork forgets it.
          </P>
        </Text>
      </Sheet>
      <Sheet n={3}>
        <Title>Your questions</Title>
        <Text className="mt-6">
          <P>
            For a free question, your browser sends our server the question and the passages that match. The server passes them to Gemma, an AI model that runs on Cloudflare, and streams the answer back. If Gemma is slow or used up for the day, they go to Groq. <L k="nostore">We don’t store the question, the passages or the answer.</L>
          </P>
          <P>
            <A href="https://developers.cloudflare.com/workers-ai/platform/data-usage/">Cloudflare says</A> it doesn’t train AI on this text and doesn’t keep it after answering. <A href="https://console.groq.com/docs/your-data">Groq says</A> it doesn’t keep it by default.
          </P>
          <P>
            With your own key, <L k="straight">your browser sends them straight to the company you picked.</L> That company’s privacy policy applies. A short PDF may go to them whole, so the AI can read all of it.
          </P>
        </Text>
      </Sheet>
      <Sheet n={4}>
        <Title>Your key</Title>
        <Text className="mt-6">
          <P>
            <L k="key">The key sits in your browser’s storage.</L> It leaves only in requests to the AI company it belongs to. “Remove key” in the key box deletes it.
          </P>
        </Text>
      </Sheet>
      <Sheet n={5}>
        <Title>The one number</Title>
        <Text className="mt-6">
          <P>
            To share the free questions fairly, <L k="count">we count how many each network uses in a day.</L> We scramble the network address with a secret that changes every day, and we delete the counts and secrets from past days.
          </P>
          <P>
            Cloudflare hosts the site and handles each visit under its own <A href="https://www.cloudflare.com/privacypolicy/">privacy policy</A>.
          </P>
        </Text>
      </Sheet>
      <Sheet n={6}>
        <Title>Cookies, ads and the library</Title>
        <Text className="mt-6">
          <P>
            <L k="cookies">The PDF tool sets no cookies, shows no ads and runs no trackers.</L>
          </P>
          <P>
            <A href="/library">The study library</A> has accounts, so it works differently. It stores your email and the files you upload there, and deletes them when you delete your account.
          </P>
        </Text>
      </Sheet>
    </>
  ),
};

export const library: PageInfo = {
  path: "/library",
  menu: "Study library",
  title: "Study Library: Spaced Repetition From Your PDFs | GroundWork",
  description: "Save your PDFs in a free account. GroundWork makes cited flashcards, notes and quizzes, and plans when each card comes back.",
  asks: [
    { q: "What does an account add?", a: "Your files, cards and quizzes stay saved. [[p1|It keeps your files, cards and quizzes]] Each card comes back on the day you’re about to need it. [[p2|Those are the real gaps]]" },
    { q: "When does a card come back?", a: "After 1 day, then 6, then 15, then 38, if you keep rating it Good. [[p2|for a card you rate Good four times in a row]]" },
    { q: "How does it find weak topics?", a: "It scores each topic from your quiz answers and the cards you forget. [[p3|Each topic gets a score from your quiz answers and the cards you forget]]" },
    { q: "What does it cost?", a: "Nothing. [[p1|It’s free]]" },
    { q: "What doesn’t work?", a: "YouTube lectures often fail on this site, because YouTube blocks our server. [[p4|YouTube often blocks our server]]" },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Save your files. </span>
          <span>It brings back the </span>
          <span>
            <Promise>cards you forget.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)] max-w-[40ch] text-lead">
          The study library is the part of GroundWork with an account. <L k="keeps">It keeps your files, cards and quizzes,</L> and plans your reviews. <L k="price">It’s free.</L>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-9">
          <a href="/register" className="btn btn-primary btn-lg max-sm:w-full">Create a free account</a>
          <a href="/login" className="btn btn-quiet btn-lg max-sm:w-full">Sign in</a>
        </div>
      </Sheet>
      <Sheet n={2}>
        <Title>Know a card, and you see it less.</Title>
        <div className="mt-9 max-w-[34rem]">
          <Intervals days={[1, 6, 15, 38]} />
        </div>
        <Text className="mt-9">
          <P>
            <L k="gaps">Those are the real gaps for a card you rate Good four times in a row.</L> Forget one, and it comes back in ten minutes.
          </P>
          <P>The method is SM-2, the one Anki’s classic scheduler grew from.</P>
        </Text>
      </Sheet>
      <Sheet n={3}>
        <Title>It knows which topic is slipping.</Title>
        <Text className="mt-7">
          <P>
            <L k="score">Each topic gets a score from your quiz answers and the cards you forget.</L> The weakest topics move to the front of your review queue.
          </P>
          <P>Notes, cards and quiz questions all name the page they came from. The ones that can’t name a page get dropped.</P>
        </Text>
      </Sheet>
      <Sheet n={4}>
        <Title>One thing it can’t do yet.</Title>
        <Text className="mt-7">
          <P>
            The library can read YouTube lectures, but <L k="youtube">YouTube often blocks our server.</L> PDFs and text files work. If you <A href="https://github.com/Chaitaneya/GroundWork">run GroundWork yourself</A>, videos work too.
          </P>
        </Text>
        <a href="/register" className="btn btn-primary btn-lg mt-10 max-sm:w-full">Create a free account</a>
      </Sheet>
    </>
  ),
};

