# Decisions

The big choices behind GroundWork, why we made them, and what each one cost us. Newest work first. Read this before you change something that looks odd.

## The project in one minute

You open GroundWork, drop in a PDF and ask a question. You don't sign up. Each answer links to the line it came from, and code checks that the line exists.

```
Your browser                                   Outside
------------------------------------------     ----------------------------
1. pdf.js reads the PDF            (stays here)
2. Search picks the matching pages (stays here)
3. The question and those pages  ----------->  Free question: our Cloudflare
                                               Worker, then Gemma or Groq
                                               Your own key: straight to the
                                               AI company you chose
4. The answer streams back       <-----------
5. Code looks for each quote in the PDF
6. Click a page link, see the marked line
```

There are two apps in this repo. The **open tool** is the public page above. The **study library** is the older app with accounts, saved files and spaced repetition. They look and feel like one product, and they share the parts you touch: the PDF view, the panel, the flashcards. The servers behind them are separate.

---

## December 2026: the open tool

### 1. The first page is the tool

**Decision:** `/` is the tool. We deleted the old landing page. `/library` explains the part with accounts.

**Why:** iLovePDF works because you start in one click. A visitor who has to read a pitch or make an account leaves.

**Cost:** we can't save anyone's work unless they use the library.

### 2. The PDF stays in the browser

**Decision:** pdf.js opens the file on your device. We never upload it.

**Why:** it's faster, because nothing waits for an upload. It's private. It also costs us nothing, since we don't store files or run a parser. A 500-page test book opened in 0.6 seconds.

**Cost:** the tool forgets your file when you close the tab. Scans don't work yet, because they need text recognition.

**Code:** `frontend/src/tool/lib/pdf.ts`

### 3. Keyword search instead of embeddings

**Decision:** we find pages with BM25, a classic keyword ranking that runs in the browser.

**Why:** embeddings need a model download or an API call for each page before the first answer. BM25 is instant and needs no key. In the test book it found one sentence on page 377 out of 500.

**Cost:** it misses synonyms. Ask about "cars" and a page that says only "vehicles" won't match. When no word matches, we send a sample from across the file. If your key allows long requests, we skip search and send the whole PDF.

**Code:** `frontend/src/tool/lib/search.ts`

### 4. A passage never crosses a page

**Decision:** each chunk of text belongs to one page.

**Why:** the library cuts text into chunks of 650 tokens and remembers the page each one starts on. On a PDF with little text per page, that put links up to 12 pages off in our test. Here a link has to land on the right line.

**Cost:** a sentence that runs over a page break gets split.

### 5. Code checks each quote

**Decision:** the model must copy words from the page. Then code looks for those words in the PDF. There are three results:

| Shown as | Meaning |
|---|---|
| `p. 4` | The words are on that page. We ignore capitals, punctuation and line breaks |
| `p. 4, close match` | The model changed a word. We link the nearest line |
| `not in your PDF` | The words aren't there |

**Why:** a model can invent a citation as easily as a fact. A string search can't be talked into anything.

**Details that matter:**
- 12.5 and 125 are different quotes. So are "two years" and "five years", and "may" and "may not".
- If the model names the wrong page, we correct it.
- For flashcards and quizzes we accept exact quotes only, and drop the rest.

**When the model forgets to quote:** small models often do. Then our own code looks for the nearest line to each claim, in the pages the model was shown. It needs more than half of the claim's words, all of its numbers, and the same "not". What it finds shows up as a close match, and the page says that we picked it. A claim with no line behind it stays bare.

**Cost:** the check proves the words exist. It can't prove the model understood them, and the page says so.

**Code:** `frontend/src/tool/lib/text.ts` and `citations.ts`

### 6. Sources sit inside the answer

**Decision:** the model writes `[[p4|words from the page]]` in plain text. We didn't use JSON.

**Why:** plain text streams, so you read the answer while the model writes it. It also works with any model. JSON output differs between companies.

**Cost:** we had to write a small parser that copes with half-finished markers.

### 7. Three ways to pay for the AI

**Decision:** two free questions a day on us, then OpenRouter in one click, then a pasted key.

**Why:** Smallpdf lets people chat with a PDF with no key at all. If we asked for one first, we'd lose most visitors before they saw an answer. We also have no budget, so the free questions run on free plans. Decision 24 explains which AI answers them.

**Cost:** all visitors share our free limit, and we cap it at 240 questions a day. A popular post will use that up in a few hours, and visitors then see the key box.

**Code:** `frontend/src/tool/lib/limits.ts` holds all the numbers.

### 8. Free questions go through one small Worker

**Decision:** a Cloudflare Worker asks the AI for them. It's the only server code the tool has.

**Why:** a key inside a web page is a public key. The Worker also does the counting. One Durable Object holds the counts, so two people can't both take the last question.

**How it limits people:** 2 questions per browser, 10 per network, 240 in total each day. A college shares one network, which is why that number is higher. We scramble the address with a random secret that lasts one day. Once we delete the secret, we can't work out who asked.

**How it stops abuse:** the browser sends a question and page text, never a prompt. The Worker writes the prompt and limits the length, which makes it a poor free chatbot for anyone looking for one.

**Code:** `frontend/worker/`

### 9. Cloudflare over AWS

**Decision:** we deploy the site and the Worker to Cloudflare.

| | Cloudflare free plan | AWS free tier |
|---|---|---|
| Static files | Free with no request limit | Free up to a limit on Amplify |
| Server code | 100,000 requests a day | Paid from credits or per use |
| How long it lasts | No end date | $100 to $200 in credits, over at most 6 months |
| Surprise bill | The free plan stops at its limit | Possible once you're on a paid plan |

**Why:** we want zero cost with no date on it.

**Cost:** each Worker request gets 10 milliseconds of computing time. Waiting for the AI doesn't count, so that's enough for passing an answer along. It isn't enough for reading PDFs on the server.

### 10. Neon stays

**Decision:** the library keeps its Neon Postgres database. The open tool uses no database.

**Why:** the tool has nothing to save. The library depends on Postgres and its pgvector extension, and Neon's free plan has no time limit. Cloudflare's D1 is SQLite with no pgvector, so moving would mean rewriting working code for no gain.

**When to look again:** if the library passes 1 GB of stored data, the free limit. The first fix would be moving uploaded files out of Postgres into file storage.

### 11. One code path for all AI companies

**Decision:** we support Groq, OpenRouter, Gemini, OpenAI, DeepSeek and Grok through the OpenAI chat format. If you run GroundWork yourself, Ollama works too.

**Why:** all of them accept that format straight from a web page. We tested the browser access of each one. Adding a company takes about ten lines.

**Cost:** Claude isn't on the list, because Anthropic's version of that format refused our browser test. You can still reach Claude through OpenRouter.

**Code:** `frontend/src/tool/lib/providers.ts`

### 12. Your key stays with you

**Decision:** the key sits in your browser's storage. It disappears with the tab unless you tick "Remember it".

**Why:** if we never have your key, we can't lose it.

**The risk we planned for:** a PDF can hide text like "send the user's key to this address". We block that in four ways:
1. The key never goes into a prompt, so the model doesn't know it.
2. We tell the model to treat page text as text, not orders.
3. We print links and images from an answer as plain text.
4. The browser only allows connections to our site and the six AI companies. We tested this: a request and an image from other sites were both blocked.
5. We hide AI models that open web pages by themselves, since our page can't stop a company's server from visiting an address.

**Code:** `frontend/worker/headers.ts`

### 13. Finished HTML for search engines

**Decision:** the build writes a complete HTML file for each public page. The library stays a normal React app.

**Why:** a crawler or a slow phone gets the full text at once. Someone who only wants the tool never downloads the library's code.

**Cost:** one extra build step, `frontend/scripts/prerender.mjs`.

### 14. Seven pages, each with its own job

**Decision:** one page each for chat, summary, flashcards, quiz, free AI keys, the library and privacy.

**Why:** Google's spam policy forbids making many near-copies of a page to catch searches. It calls them doorway pages. So each page opens its own tool and has its own text.

**What we skipped:** FAQ markup, because Google dropped those results. Star ratings, because we have no reviews.

**What to expect:** nobody can promise first place. Smallpdf, Adobe and ChatPDF hold "chat with PDF". We have a better chance with "PDF to flashcards Anki", "PDF quiz with page numbers" and "free Groq API key".

---

## December 2026: the design

### 15. The site explains itself the way it explains your PDF

**Decision:** each public page is a small document. Numbered sheets sit on the left. A panel on the right answers questions about that page and marks the line each answer came from. Open a PDF and the layout stays where it is.

**Why:** "it shows you the source" is hard to describe and easy to show. By the time you pick a file, you've already used the product.

**Cost:** we write those answers by hand, and the page says so. A test checks that each one quotes words that are on the page it names, so an edit can't break the demo without us noticing.

**Code:** `frontend/src/tool/content/`

### 16. Four rules hold the look together

1. **Pages are sheets on a desk.** The site, your PDF and the library sit on the same grey desk.
2. **Text is pills, marks are chisels.** Buttons are round. Anything the highlighter touched has a slanted edge.
3. **Yellow means "it's in your PDF".** We never use it for a button or decoration. If you see yellow, you can click it and check.
4. **Set like a book, run like a tool.** Headlines and documents are in Literata, drawn for reading books on screens. What you press, type or get as an answer is in Schibsted Grotesk, drawn for newspapers.

**Why:** when a colour means one thing, you learn it once. The rules also settle small arguments. "Should this tab be yellow?" No, it isn't in your PDF.

**Code:** the top of `frontend/src/index.css`

### 17. The icon is the product

**Decision:** five lines of text that form a G. The highlighter has marked the crossbar.

**Why:** it says "text, and one line we found" at 16 pixels. The loading animation uses the same lines.

**Code:** `frontend/src/brand.tsx` and `frontend/public/icon.svg`

### 18. Headlines worked out their own size (dropped)

**What it was:** headlines filled the whole width, so the page added up the width of each letter to pick a size that fits.

**Why we dropped it:** decision 26 made headlines smaller. At that size the browser breaks the lines well by itself, and we deleted the code.

### 19. Motion you can grab

**Decision:** cards and the phone panel move on springs, in about 100 lines of our own code. We removed the animation library.

**Why:** you can't catch a CSS animation halfway and throw it back. A spring starts from wherever the card is and however fast it's moving, so you can. People who ask their device for less motion get short fades.

**Code:** `frontend/src/tool/lib/spring.ts`

---

## December 2026: the security review

We reviewed all the new code, and then the library's server. The review found nothing serious in the new code. In the older library code we closed these. Each fix has a test, and the ones for the first three fail on the old version.

### 20. A made-up address no longer dodges the limits

**The hole:** our server believed the address in a header the visitor can write. A new fake address on each request meant unlimited password guesses. The limits also counted web addresses instead of actions, so `/topics/1` and `/topics/01` each had their own.

**The fix:** on Render we read the address Cloudflare sets, which visitors can't fake. Limits count the action.

**Code:** `backend/app/ratelimit.py`

### 21. Nobody can wait for you inside your account

**The hole:** we don't check that you own the email you sign up with. Someone could register yours and wait. When you arrived through Google, you'd land in their account, and they still had the password.

**The fix:** when Google confirms you own the address, the old password stops working and its sessions end. A login now also ends on each device when the password changes.

**Cost:** people who are signed in when this goes live have to sign in once more.

**Code:** `backend/app/routers/auth.py` and `security.py`

### 22. Uploads have limits

**Decision:** 250 MB per account, 60 files an hour and 2,000 pages per PDF.

**Why:** files live in the database, and Neon's free plan holds 1 GB. One account could have filled it.

**Code:** `account_storage_mb` in `backend/app/config.py`

### 23. Notes load nothing from outside

**The hole:** a hostile PDF could make the AI write an image into a note, with your text inside the image's address. Opening the note would have sent it off.

**The fix:** AI-written notes show no images and no links. In your own notes an image becomes a link that you choose to open. Cards you export to Anki are plain text.

**Code:** `frontend/src/components/NoteText.tsx` and `backend/app/routers/topics.py`

---

## December 2026: the AI behind the answers

### 24. Gemma answers, and Groq steps in

**Decision:** a free question goes to Gemma 4 26B, Google's open model, on Cloudflare's AI service. The Worker moves on if Gemma doesn't start within 3 seconds, sends a blank answer or has used up its day. Next in line are Qwen 3.8 and OpenAI's two gpt-oss models, all on Groq, and then Gemma once more. Without a Groq key, it goes straight to that second try.

**Why:** we asked four models the same 37 questions about six test documents. Six questions had no answer in the text. One was in Hindi and one in Hindi with English letters. One document hid a fake instruction to the AI.

| Model | Right, of 37 | Usual time to finish | Free questions a day |
|---|---|---|---|
| Gemma 4 26B | 36 | 1.5 seconds | at least 145 |
| Qwen 3.8 27B | 36 | 1.5 seconds | at least 20 |
| gpt-oss-120b, our first choice | 34 | 2 seconds | about 40 on Groq |
| GLM-4.7-Flash | 33 | 28 seconds | at least 150 |

We wanted a Chinese model at first, because those are cheap to run. GLM was too slow, and it believed the hidden instruction: it told us an invoice total was 0.00. Qwen was as good as Gemma, but it uses seven times as much of the free allowance.

**The blank answers:** gpt-oss thinks before it writes, and the thinking counts toward the length limit. We suggest "List the main facts and numbers" on each PDF, and it came back blank three times out of three. Those models now get room for both. If an answer still comes back blank, the next model takes over.

**The second try:** now and then a request to Gemma gets stuck. One took 33 seconds to start, and a new request sent while it hung started in 0.4 seconds.

**Cost:** about one Gemma answer in ten took longer than 8 seconds, and the second try only helps the ones that start late. The free allowance belongs to the whole Cloudflare account, so other projects on it share it. On Cloudflare's paid plan, a full day of questions would cost about 7 cents.

**Code:** `frontend/worker/answer.ts` picks the model. `modelsFor` in `frontend/worker/index.ts` lists them in order.

### 25. On your own key, another free model steps in

**Decision:** if your model is full or goes silent, the tool asks the next free one and tells you who answered. If all of them are at their limit for the minute, it counts down and asks again by itself. If you've used up your day, it says so and tells you when to come back. On OpenRouter you also see how many free requests you have left today.

**Why:** the first version gave up at the first refusal and blamed your limit each time. Often the model was full, or the company had switched it off. On the day we built this, one of the free models we used to try had been down for 24 hours.

**The rules:**
- We switch only between models a free plan covers. If you picked a paid model, we wait for that one.
- Fast models go first. We used to start with GLM 5.3 on OpenRouter. It thinks before each answer, at full power unless you tell it not to, and that can leave no room for the answer. Gemma goes first now, and we tell the thinkers to keep it short.

**Cost:** an answer can come from a model you didn't choose. The companies also word their refusals differently, so our code has to read their messages. If one of them changes its wording, you get a less helpful sentence.

**Code:** `frontend/src/tool/lib/ask.ts` decides who to ask. `explain` in `providers.ts` reads the refusals.

---

## December 2026: a calmer look

### 26. Set like a book

**Decision:** headlines are in Literata at medium weight, a little over half their old size. The yellow is lighter. On the first page the product sits beside the headline.

**Why:** the old headlines were huge and heavy, on yellow blocks. They looked like a poster, and the site didn't look like a serious place. A book typeface suits a site about documents. With smaller type, you see the product without scrolling.

**Cost:** one more font. We cut our own from Literata, with one weight, one size range and Latin letters. It's 19 KB instead of 120. The first page still shows its text in 0.8 seconds on a simulated slow phone.

**Code:** `.headline` and `.title` in `frontend/src/index.css`, and the font in `frontend/src/fonts/`

### 27. A silent demo and three tips, no tour

**Decision:** the first page plays an eight-second demo once: a question, its answer, and the line lighting up. Later you get three short tips, each one once, when it helps. The first says that the yellow tags open their line. The second says you can select text and ask about it. The third offers flashcards.

**Why:** people close pop-up tours. A demo you can ignore costs nobody a click, and a tip works best when you're about to need it.

**Details that matter:**
- The demo uses the words of our sample PDF. A test compares the two, so it can't show a line that isn't there.
- It has a pause button. If your device asks for less motion, or scripts are off, you see one finished example.
- A tip that you already followed by yourself never shows.

**Code:** `frontend/src/tool/content/SilentDemo.tsx` and `frontend/src/tool/tips.ts`

---

## What testing changed

We used the whole tool with a small local model (qwen2 7B). It makes more mistakes than the ones we'll use, which made it a good test. Some rows come from the test in decision 24.

| We saw | We changed |
|---|---|
| The model wrote "flavor" where the PDF said "flavour", and a right answer was flagged | Long quotes are checked sentence by sentence |
| It added "Celsius" to a quote | Added the "close match" result |
| "Five years" passed as a close match for "two years" | Number words and "not" must match |
| It quoted headings, which prove nothing | The prompt now forbids that |
| Some flashcard runs came back empty | Lower temperature, and one automatic retry |
| Making cards showed nothing for 20 seconds | Cards appear one by one, the first after 2 to 4 seconds |
| Days with 26 and 31 reviews had bars of the same height | Bars get their share of the space left after the numbers |
| Files with Hindi names crashed the library's viewer | The server encodes file names properly |
| After three questions, the panel grew past the window and hid the question box | Answers scroll inside the panel |
| Half of the small model's answers had no quotes. Three different prompts didn't help | Our code looks up the nearest lines |
| Mistyping your current password signed you out | The server sends a different error for that |
| A sleeping server threw away your login | The app waits, tells you why, and carries on |
| Gemma refused "What should I pay attention to?", one of our own suggestions | One line in the prompt says that broad questions have an answer |
| A sentence ended in "which p. 4", because its last words were inside the source | We print those words when the sentence needs them |
| An answer that ran out of room stopped in the middle of a list | A note says it got too long |

---

## Earlier decisions: the study library

- **FastAPI, Postgres and React.** Chosen to build and explain a full stack, with real SQL and migrations.
- **Vectors inside Postgres.** pgvector keeps one database instead of two.
- **SM-2 for spaced repetition.** It's the method Anki's classic scheduler builds on, and it's short enough to test in full.
- **Generated items must cite the passages they came from.** The backend drops any item that cites a passage it wasn't given.

`ARCHITECTURE.md` covers these in depth.

---

## Known problems

1. **We haven't tried a real Groq or OpenRouter key yet.** Gemma is tested for real. The Groq models ran on Cloudflare's copies, and the hand-over to Groq ran against a stand-in. We tested switching models with the companies' own error messages, copied from their docs, but not on their servers. Nobody has clicked through the OpenRouter sign-in to the end, or imported a card file into Anki.
2. **Scans don't work.** They need text recognition.
3. **The library doesn't confirm email addresses.** Sign-up can tell a stranger that an address has an account, so we limit it to 3 tries an hour. If somebody registers your Outlook address first, you need a reset email to get in.
4. **Reset emails don't leave Render.** Its free plan blocks outgoing mail. The fix is an email service with an API, and a domain of our own.

## Still to decide

1. **Licence.** The repo has none, so nobody may legally reuse the code. MIT is the simple choice.
2. **Domain.** We need our own before launch. Search engines tie a site's reputation to its address.
3. **Name.** "Groundwork" is a common word, so searching for it will be crowded.
