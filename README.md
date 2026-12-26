<p align="center">
  <a href="https://groundworkpdf.app"><img src="frontend/public/hero_banner.png" alt="GroundWork. Ask your PDF anything. You get the answer and the exact line it came from." width="820"></a>
</p>

# GroundWork

Chat with a PDF, summarize it, or turn it into flashcards and quizzes. Each answer marks the line it came from. GroundWork runs in your browser, it's free, and you don't need an account.

**[Open GroundWork](https://groundworkpdf.app)**

![A PDF on the left with one line marked in yellow. On the right, the question "How long can the dough stay in the fridge?" and an answer that links to page 2.](.github/tool.png)

## What you can do

- **Ask.** You get an answer with links to the lines behind it.
- **Summarize.** The main points, each with its page.
- **Make flashcards.** Study them there, save them as an Anki deck (`.apkg`) or copy them to Quizlet. Each card in Anki shows its line and page.
- **Take a quiz.** After each answer you see the line that settles it.

Two of these a day are free without signing in. For more, sign in with OpenRouter (one click, also free) or paste your own key from Groq, Gemini, OpenAI, DeepSeek or xAI.

## Why you can check it

An AI can invent a source as easily as a fact. So the AI has to copy words from the page, and then plain code looks for those words in your PDF. If they're there, you get a link that marks the line. If they aren't, the answer says "not in your PDF", and a flashcard goes in the bin before you see it.

The check proves the words exist. It can't prove the AI understood them, so read the line.

## What happens to your file

Your browser opens the PDF on your device, and nothing uploads it. To answer, the AI gets the text it needs. On a free question that text passes through our server, which doesn't store it. On your own key it goes straight from your browser to the company you picked.

Scanned pages don't work yet, because they're pictures of text.

## Run your own copy

You need [Node](https://nodejs.org) 22.13 or newer.

```bash
git clone https://github.com/Chaitaneya/GroundWork.git
cd GroundWork/frontend
npm install
npm run dev
```

Open http://localhost:5173, choose a PDF and sign in. With [Ollama](https://ollama.com) you can use a model on your own computer, and then nothing leaves it.

To put it online with free questions for your visitors, use Cloudflare's free plan:

```bash
npx wrangler login
npm run deploy
```

| If you want | Do this |
|---|---|
| Your own domain | Add the domain to Cloudflare, then `npm run build && npx wrangler deploy --domain example.com` |
| Search engines to find it | Put `SITE_URL=https://example.com` in `frontend/.env.production.local` and deploy again |
| A second AI for busy hours | `npx wrangler secret put GROQ_API_KEY`, with a free key from Groq |
| Other limits for visitors | Change `frontend/src/tool/lib/limits.ts` |

## How it works

```
Your browser                                   Outside
------------------------------------------     ----------------------------
1. pdf.js reads the PDF            (stays here)
2. Search picks the matching pages (stays here)
3. The question and those pages  ----------->  Free: our Cloudflare Worker,
                                               then Gemma or Groq
                                               Your own key: straight to the
                                               AI company you chose
4. The answer streams back       <-----------
5. Code looks for each quote in the PDF
6. Click a page link, see the marked line
```

React 19, TypeScript, Tailwind and pdf.js, with one small Cloudflare Worker for the free questions. It stores no questions and no files, only daily totals. `npm run stats` shows them.

- [decisions.md](decisions.md) explains each big choice: what we picked, why, and what it cost.
- [frontend/src/tool](frontend/src/tool) is the tool. Start with `lib/pdf.ts`, `lib/search.ts` and `lib/citations.ts`.
- [frontend/worker](frontend/worker) is the server side of the free questions.

## The study library

The repo also holds an older app with accounts, saved files, spaced repetition and a FastAPI server. [backend/README.md](backend/README.md) says how to run it, and [ARCHITECTURE.md](ARCHITECTURE.md) walks through its code.

## Help out

Did a PDF come out wrong? [Open an issue](https://github.com/Chaitaneya/GroundWork/issues) and say what you asked and what you expected. If you change code, run this in `frontend/` first:

```bash
npm test
npm run lint
```

There's no licence yet, so ask before you reuse the code.

Made by [Chaitanya Pareek](https://github.com/Chaitaneya).
