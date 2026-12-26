import { A, Headline, L, Lead, OpenPdf, P, Promise, Sheet, Steps, Text, Title } from "./parts";
import type { PageInfo } from "./types";

const OwnKey = ({ what }: { what: string }) => (
  <P>
    {what} the whole file, so this runs on your own AI key. OpenRouter gives you 50 free requests a day, and you connect it with one button. <A href="/free-ai-key">Compare the free keys</A>
  </P>
);

export const summarizer: PageInfo = {
  path: "/pdf-summarizer",
  menu: "Summarize a PDF",
  mode: "summary",
  title: "Free PDF Summarizer With Page Links | GroundWork",
  description: "Summarize a PDF and check each point against the page it came from. Pick the pages you want. No account needed, and your file stays on your device.",
  summary: `This page explains how GroundWork summarizes a PDF, and how you check the result.
- You get two sentences, then four to eight points with the facts and numbers. [[p2|two sentences on what the document says]]
- Each point links to the line it came from. [[p2|Each point ends with a page link]]
- You can summarize one chapter instead of the whole file. [[p3|Set a page range to summarize one chapter]]
- A summary leaves things out, so read the original before you rely on it. [[p4|A summary leaves things out]]`,
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Summarize a PDF, </span>
          <span>
            with a <Promise>page link</Promise>{" "}
          </span>
          <span>
            <Promise delay={260}>on every point.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)]">
          <Lead>Read the short version first. Click a point to see the line behind it.</Lead>
        </div>
        <OpenPdf />
      </Sheet>
      <Sheet n={2}>
        <Title>You get the point, then the proof.</Title>
        <Text className="mt-7">
          <P>
            You get <L k="shape">two sentences on what the document says, then four to eight points</L> with its facts, numbers and decisions.
          </P>
          <P>
            <L k="links">Each point ends with a page link.</L> Click it and you land on the line, marked in yellow.
          </P>
          <OwnKey what="A summary reads" />
        </Text>
      </Sheet>
      <Sheet n={3}>
        <Title>One chapter or the whole book.</Title>
        <Text className="mt-7">
          <P>
            <L k="range">Set a page range to summarize one chapter.</L> Leave it alone to cover the whole file.
          </P>
          <P>
            Small free plans can’t take a long file in one go. <L k="parts">GroundWork reads it in parts, takes notes on each part, then writes one summary from the notes.</L> It tells you how many requests that takes before you start.
          </P>
        </Text>
      </Sheet>
      <Sheet n={4}>
        <Title>Read the original before you sign anything.</Title>
        <Text className="mt-7">
          <P>
            <L k="leaves-out">A summary leaves things out, and the AI decides what.</L> For a contract or a medical report, open the page links and read the lines themselves.
          </P>
          <P>
            If you need one fact, <A href="/">ask the PDF a question</A>. It’s quicker, and the first two each day are free.
          </P>
        </Text>
      </Sheet>
    </>
  ),
};

export const flashcards: PageInfo = {
  path: "/pdf-to-flashcards",
  menu: "PDF to flashcards",
  mode: "cards",
  title: "PDF to Flashcards Free, With Anki Export | GroundWork",
  description: "Turn lecture notes or a textbook chapter into flashcards. Each card links to its page in your PDF. Study here or export to Anki. No account needed.",
  cards: [
    { question: "What does code look for in your PDF?", answer: "The quote the AI copied from the page.", page: 2, quote: "Code looks for that quote in your PDF" },
    { question: "What happens to a card whose quote isn’t there?", answer: "It goes in the bin before you see it.", page: 2, quote: "the card goes in the bin before you see it" },
    { question: "When do the cards you missed come back?", answer: "At the end of the round.", page: 3, quote: "The ones you missed come back at the end" },
    { question: "Where does Anki show the page number?", answer: "Under each answer.", page: 3, quote: "The page number sits under each answer" },
    { question: "How many cards should you make for one chapter?", answer: "About 20.", page: 4, quote: "make 20 cards" },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Turn a PDF into </span>
          <span>flashcards that </span>
          <span>
            <Promise delay={260}>show their page.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)]">
          <Lead>Make 10 to 40 cards from your notes. Flip one, then open the page it came from.</Lead>
        </div>
        <OpenPdf />
      </Sheet>
      <Sheet n={2}>
        <Title>Made-up cards go in the bin.</Title>
        <Text className="mt-7">
          <P>
            The AI writes a question, an answer and a quote from the page. <L k="look">Code looks for that quote in your PDF.</L> <L k="bin">If the words aren’t there, the card goes in the bin before you see it.</L>
          </P>
          <P>The question and the answer are still the AI’s words. If a card looks odd, open its page.</P>
          <OwnKey what="Making cards reads" />
        </Text>
      </Sheet>
      <Sheet n={3}>
        <Title>Study here, or take them to Anki.</Title>
        <Text className="mt-7">
          <P>
            Swipe right when you know a card and left when you don’t. <L k="again">The ones you missed come back at the end.</L>
          </P>
        </Text>
        <div className="mt-8">
          <Steps
            items={[
              ["Click “Export to Anki”", "Your browser downloads a text file."],
              ["In Anki, choose File, then Import", "Pick the file you downloaded."],
              ["Choose a deck", <L k="anki">The page number sits under each answer, so you can find the source later.</L>],
            ]}
          />
        </div>
      </Sheet>
      <Sheet n={4}>
        <Title>Twenty cards a chapter beat forty a book.</Title>
        <Text className="mt-7">
          <P>
            <L k="twenty">Set the page range to the chapter you’re studying and make 20 cards.</L> Forty cards from a 300-page book skip most of it.
          </P>
          <P>
            Want to test yourself first? <A href="/pdf-to-quiz">Take a quiz</A>. Want cards that come back days later? <A href="/library">The study library</A> plans that for you.
          </P>
        </Text>
      </Sheet>
    </>
  ),
};

export const quiz: PageInfo = {
  path: "/pdf-to-quiz",
  menu: "PDF to quiz",
  mode: "quiz",
  title: "PDF to Quiz: Free Multiple-Choice Maker | GroundWork",
  description: "Make a multiple-choice quiz from a PDF and take it in your browser. After each answer, see the line in the PDF that settles it. No account needed.",
  quiz: [
    {
      question: "What do you see after you pick an answer?",
      options: ["A hint for the next one", "If you were right, with a link to the line", "Your score so far", "The AI’s confidence"],
      correct: 1,
      page: 2,
      quote: "you see right away if you were right, with a link to the line",
    },
    {
      question: "Why does GroundWork shuffle the options?",
      options: ["To make the quiz harder", "So friends can’t copy", "AI models like to put the right answer first", "To fit the screen"],
      correct: 2,
      page: 3,
      quote: "AI models like to put the right answer first",
    },
    {
      question: "What happens to a question whose quote isn’t in your PDF?",
      options: ["You get a warning", "It moves to the end", "The AI rewrites it", "It gets dropped"],
      correct: 3,
      page: 3,
      quote: "we drop the question",
    },
  ],
  sheets: (
    <>
      <Sheet n={1} first>
        <Headline>
          <span>Turn a PDF into </span>
          <span>
            a quiz. See the <Promise>line</Promise>{" "}
          </span>
          <span>
            <Promise delay={260}>behind each answer.</Promise>
          </span>
        </Headline>
        <div className="mt-[clamp(1.25rem,3.4cqi,2.25rem)]">
          <Lead>Test yourself on your own notes. Miss one, and you land on the paragraph to read again.</Lead>
        </div>
        <OpenPdf />
      </Sheet>
      <Sheet n={2}>
        <Title>You find out on the spot.</Title>
        <Text className="mt-7">
          <P>
            You get 5 to 20 questions with four options each. <L k="instant">Pick one and you see right away if you were right, with a link to the line.</L>
          </P>
          <P>
            <L k="missed">At the end, the ones you missed sit in one list.</L> Read those pages again, then retake them.
          </P>
          <OwnKey what="Writing a quiz reads" />
        </Text>
      </Sheet>
      <Sheet n={3}>
        <Title>Each question has to prove itself.</Title>
        <Text className="mt-7">
          <P>
            Each question comes with a quote from the page. <L k="drop">If the words aren’t in your PDF, we drop the question.</L>
          </P>
          <P>
            We shuffle the options, because <L k="shuffle">AI models like to put the right answer first.</L>
          </P>
          <P>The three wrong options come from the AI. Now and then one of them is also right. If you disagree with a question, trust the page.</P>
        </Text>
      </Sheet>
      <Sheet n={4}>
        <Title>Read a chapter, close it, take ten questions.</Title>
        <Text className="mt-7">
          <P>
            <L k="habit">Set the page range to the chapter you just read, and answer without looking back.</L> You’ll know in five minutes what stuck.
          </P>
          <P>
            Then turn the chapter into <A href="/pdf-to-flashcards">flashcards</A> and keep the ones you missed.
          </P>
        </Text>
      </Sheet>
    </>
  ),
};
