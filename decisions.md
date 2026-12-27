# Decisions

The big choices behind GroundWork, why we made them, and what each one cost us. Read this before you change something that looks odd.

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

**Decision:** `/` is the tool. We deleted the old landing page. The part with accounts is one link in the sign-in box.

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
| `Page 4` | The words are on that page. We ignore capitals, punctuation and line breaks |
| `Page 4, close match` | The model changed a word. We link the nearest line |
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

**Decision:** two free questions a day on us, then OpenRouter in one click, then a pasted key. A summary, a deck or a quiz counts as one question.

**Why:** Smallpdf lets people chat with a PDF with no key at all. If we asked for one first, we'd lose most visitors before they saw an answer. We also have no budget, so the free questions run on free plans. Decision 27 explains which AI answers them.

**Cost:** all visitors share our free limit, and we cap it at 240 questions a day. A popular post will use that up in a few hours, and visitors then have to sign in.

**Code:** `frontend/src/tool/lib/limits.ts` holds all the numbers.

### 8. Free questions go through one small Worker

**Decision:** a Cloudflare Worker asks the AI for them. It's the only server code the tool has.

**Why:** a key inside a web page is a public key. The Worker also does the counting. One Durable Object holds the counts, so two people can't both take the last question.

**How it limits people:** 2 questions per browser, 40 per network, 240 in total each day. A college shares one network, and so do many phones, which is why that number is higher. We scramble the address with a random secret that lasts one day. Once we delete the secret, we can't work out who asked.

**How it stops abuse:** the browser sends page text and a question, or the word "summary", "cards" or "quiz". It never sends a prompt. The Worker writes the prompt and limits the length, which makes it a poor free chatbot for anyone looking for one.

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

**Where it runs:** since 27 December 2026 the site lives at [groundworkpdf.app](https://groundworkpdf.app). It started on a free Cloudflare address. We switched that one off, because the rules we set for our domain don't cover it. A copy without a domain keeps its free address. `npm run deploy` in `frontend/` builds the site and puts it live. The settings for our own copy stay out of Git, or other people's copies would call our server.

**No log of visits:** Cloudflare can keep a line for each visit, with the visitor's network address. We turned that off. Errors still get logged. Decision 35 says what we count instead.

**What counts toward the 100,000 requests:** the free questions, the daily totals, the library's pages, and addresses that don't exist. Pages, scripts, scripts that aren't there and the `www` redirect are plain files, and those cost nothing.

**Set in Cloudflare, not in the code:** two things you won't find in this repo. A rule under Security stops a network address for ten seconds when it sends a flood, because a flood could use up the day's 100,000 requests. A `_dmarc` record tells mail servers to treat email faked in our name as spam.

**Cost:** each Worker request gets 10 milliseconds of computing time. Waiting for the AI doesn't count, so that's enough for passing an answer along. It isn't enough for reading PDFs on the server.

### 10. Neon stays

**Decision:** the library keeps its Neon Postgres database. The open tool doesn't use it.

**Why:** the tool has nothing to save about anyone. The library depends on Postgres and its pgvector extension, and Neon's free plan has no time limit. Cloudflare's D1 is SQLite with no pgvector, so moving would mean rewriting working code for no gain.

**When to look again:** if the library passes 1 GB of stored data, the free limit. The first fix would be moving uploaded files out of Postgres into file storage.

### 11. One code path for all AI companies

**Decision:** we support Groq, OpenRouter, Gemini, OpenAI, DeepSeek and Grok through the OpenAI chat format. If you run GroundWork yourself, Ollama works too.

**Why:** all of them accept that format straight from a web page. We tested the browser access of each one. Adding a company takes about ten lines.

**Cost:** Claude isn't on the list, because Anthropic's version of that format refused our browser test. You can still reach Claude through OpenRouter.

**Code:** `frontend/src/tool/lib/providers.ts`

### 12. Your key stays with you

**Decision:** the key sits in your browser's storage, on your device. "Keep me signed in on this device" starts ticked. Untick it, and the key goes when you close the tab.

**Why:** if we never have your key, we can't lose it. The box used to start empty, so you had to sign in again on each visit.

**Cost:** on a shared computer, the next person can use your key until you sign out.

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

### 14. Four tools, four addresses

**Decision:** chat, summary, flashcards and quiz each have a page. It's the same screen with its own headline, and it opens its own tool. Privacy is the fifth page.

**Why:** if you search for "PDF to flashcards", you should land on flashcards. The tabs switch between the four without loading anything, and the Back button works.

**Cost:** each page has about 80 words, which gives Google little to read. The words live on pages of their own instead. Decision 32 explains those.

**The risk:** Google's spam policy forbids near-copies of a page made to catch searches. Ours differ by the tool they open, and the text around it is short. If Google treats them as copies, we keep the first page and take the other three out of the sitemap.

**What to expect:** nobody can promise first place. Smallpdf, Adobe and ChatPDF hold "chat with PDF". We have a better chance with "PDF to flashcards Anki" and "PDF quiz with page numbers". Links from other sites will help more than extra text.

**Code:** `frontend/src/tool/pages.ts`

---

## December 2026: the design

### 15. One screen, one job

**Decision:** the first page holds a headline, four tabs, a sheet of paper for your PDF and a sign-in button. It fits on a phone without scrolling.

**Why:** you come with a PDF and something you want to know. The version before this one also had a demo, diagrams, written guides and eight links in the footer. You had to look for the tool among the explanations.

**How it stays short:** a test fails if the page passes 90 words, has more than three signs or more than three links in the footer.

**Code:** `frontend/src/tool/Site.tsx` and `pages.test.tsx`

### 16. Three signs, no tutorial

**Decision:** three handwritten notes point at the page: "Put your PDF here", "make flashcards and quizzes too" and "Sign in here, it's free". They write themselves once, when the page opens.

**Why:** each note sits next to the thing it explains, so you don't have to read a guide first.

**Details that matter:**
- The sign-in note goes away once you're signed in. All three hide while you drag a file or wait for one.
- Phones get their own smaller drawing of each note.
- If your device asks for less motion, the notes are there from the start.

**Cost:** one more font. We kept only the letters the site needs, so it's 10 KB.

**Code:** `frontend/src/tool/Sign.tsx`

### 17. Paper, pen and highlighter

**Decision:** the look comes from a student's desk, in four rules.

1. **Paper.** White, with one thing to do on each screen.
2. **Blue is the pen.** What you press is blue, and so are the three notes.
3. **Yellow is the highlighter.** It marks words that are in your PDF. If you see yellow in an answer, you can click it and check.
4. **Say it once, in plain words, or leave it out.**

**Why:** when a colour means one thing, you learn it once. The rules also settle small arguments. "Should this button be yellow?" No, it isn't in your PDF.

**Type:** the app is in Schibsted Grotesk, drawn for newspapers. Words quoted from your document are in Literata, drawn for reading books on screens.

**Code:** the top of `frontend/src/index.css`

### 18. The logo is a page and a G

**Decision:** a page with a cut corner, drawn as a G. A yellow line runs out of it, like a line you've marked.

**Why:** the old logo was five lines of text in the shape of a G. In a browser tab, at 16 pixels, it turned into a smudge. This one has two shapes and two colours, so you can still make it out at that size. The sheet on the first page has the same cut corner.

**Code:** `frontend/src/brand.tsx` and `frontend/public/icon.svg`

### 19. One button to sign in

**Decision:** "Sign in" sits in the top right corner, on the first page and in the tool. It opens one box. OpenRouter comes first, because it's free and takes one click. A key of your own comes second. The study library's login is at the bottom.

**Why:** the first page used to have a "Sign in" for the library and a separate link called "Free AI keys". The OpenRouter button only showed up after you had opened a PDF and pressed "Add your key". Fewer people know what a key is than what "Sign in" means.

**Details that matter:**
- The button shows who answers your questions, with a green dot.
- We ask OpenRouter for a key that lasts 30 days. When it ends, the box opens by itself and your question stays where you typed it.

**Cost:** there are two kinds of sign-in, one for the AI and one for the library. The box shows both and says what each one is for.

**Code:** `frontend/src/tool/SignIn.tsx`

### 20. Back never loses your work

**Decision:** an open PDF is one step in the browser's history. The arrow in the corner, the browser's Back and a swipe on a phone all lead to the start page. The PDF, its answers and its cards wait there under "Still open". Pulling down doesn't reload the page while a PDF is open.

**Why:** a phone had no way out of an open PDF, and a swipe back left the site and dropped everything in it. We store nothing on a server, so we couldn't bring it back.

**Cost:** your browser keeps one PDF in memory while you're on the start page. A new PDF replaces it, and closing the tab still forgets it all.

**Code:** `frontend/src/tool/Site.tsx`

### 21. Motion you can grab

**Decision:** cards and the phone panel move on springs, in about 100 lines of our own code. We removed the animation library.

**Why:** you can't catch a CSS animation halfway and throw it back. A spring starts from wherever the card is and however fast it's moving, so you can. People who ask their device for less motion get short fades.

**Code:** `frontend/src/tool/lib/spring.ts`

### 22. What we tried and dropped

| What it was | Why it went |
|---|---|
| A front page laid out like a document, with questions and answers about itself | You had to get the idea before you could use the tool |
| Headlines as wide as the window | They looked like a poster |
| Headlines in a book typeface | With the handwriting, that made three styles of letters on one screen |
| An eight-second demo and three pop-up tips | The page needed explaining because it held too much. We took things off it |
| Guides under each tool, and a page about the library | You don't need to read them to start. Short guides came back later, on their own pages |

---

## December 2026: the security review

We reviewed all the new code, and then the library's server. The review found nothing serious in the new code. In the older library code we closed these. Each fix has a test, and the ones for the first three fail on the old version.

### 23. A made-up address no longer dodges the limits

**The hole:** our server believed the address in a header the visitor can write. A new fake address on each request meant unlimited password guesses. The limits also counted web addresses instead of actions, so `/topics/1` and `/topics/01` each had their own.

**The fix:** on Render we read the address Cloudflare sets, which visitors can't fake. Limits count the action.

**Code:** `backend/app/ratelimit.py`

### 24. Nobody can wait for you inside your account

**The hole:** we don't check that you own the email you sign up with. Someone could register yours and wait. When you arrived through Google, you'd land in their account, and they still had the password.

**The fix:** when Google confirms you own the address, the old password stops working and its sessions end. A login now also ends on each device when the password changes.

**Cost:** people who are signed in when this goes live have to sign in once more.

**Code:** `backend/app/routers/auth.py` and `security.py`

### 25. Uploads have limits

**Decision:** 250 MB per account, 60 files an hour and 2,000 pages per PDF.

**Why:** files live in the database, and Neon's free plan holds 1 GB. One account could have filled it.

**Code:** `account_storage_mb` in `backend/app/config.py`

### 26. Notes load nothing from outside

**The hole:** a hostile PDF could make the AI write an image into a note, with your text inside the image's address. Opening the note would have sent it off.

**The fix:** AI-written notes show no images and no links. In your own notes an image becomes a link that you choose to open. Cards you export to Anki are plain text.

**Code:** `frontend/src/components/NoteText.tsx` and `backend/app/routers/topics.py`

---

## December 2026: the AI behind the answers

### 27. Gemma answers, and Groq steps in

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

### 28. On your own key, another free model steps in

**Decision:** if your model is full or goes silent, the tool asks the next free one and tells you who answered. If all of them are at their limit for the minute, it counts down and asks again by itself. If you've used up your day, it says so and tells you when to come back. On OpenRouter you also see how many free requests you have left today.

**Why:** the first version gave up at the first refusal and blamed your limit each time. Often the model was full, or the company had switched it off. On the day we built this, one of the free models we used to try had been down for 24 hours.

**The rules:**
- We switch only between models a free plan covers. If you picked a paid model, we wait for that one.
- Fast models go first. We used to start with GLM 5.3 on OpenRouter. It thinks before each answer, at full power unless you tell it not to, and that can leave no room for the answer. Gemma goes first now, and we tell the thinkers to keep it short.

**Cost:** an answer can come from a model you didn't choose. The companies also word their refusals differently, so our code has to read their messages. If one of them changes its wording, you get a less helpful sentence.

**Code:** `frontend/src/tool/lib/ask.ts` decides who to ask. `explain` in `providers.ts` reads the refusals.

---

## December 2026: being found

### 29. The first two are free, whatever you make

**Decision:** a visitor can make a summary, a deck or a quiz without signing in, inside the same two free questions a day.

**Why:** we looked at what Google suggests when you type "PDF to flashcards", "PDF to quiz" or "PDF summarizer". "Free", "no sign up" and "without login" come up for all of them. Only questions worked that way, so a visitor from such a search met a sign-in box.

**The limits:** a free set holds 10 cards or questions. A free summary reads about 11 full pages and says where it stopped.

**Cost:** a quiz writes more than an answer does, so Cloudflare's daily allowance covers about 110 quizzes or 150 long questions.

**Code:** `frontend/worker/question.ts` and `freeMessages` in `frontend/src/tool/lib/prompt.ts`

### 30. Cards come from the whole PDF

**Decision:** for 10 cards the AI gets five pages, spread over the PDF. From each stretch we take the page with the most text.

**Why:** Gemma writes about two cards per page and stops when it has enough. We gave it 11 pages and got 10 cards, all from the first five. Telling it to cover each page didn't help. Handing it fewer pages did.

**What else it fixed:** 10 cards used to take 3 requests and 40 cards took 10. Now it's 1 and 4, so a free plan of 50 requests a day goes further.

**Cost:** a good fact on a page we skip never becomes a card. If you care about a chapter, set the page range to it.

**Code:** `pagesFor` in `frontend/src/tool/lib/study.ts`

### 31. A real Anki file, written by hand

**Decision:** "Export" gives you an `.apkg` file. We build it in the browser, in about 300 lines of our own code.

**Why:** you double-click that file and the cards are in Anki. The old export was a text file you had to set up in a dialog. An `.apkg` is a zip with a SQLite database inside, and a full SQLite for the browser is a 600 KB download. We only write a few rows, once.

**What's on a card:** the question, the answer, the words from the PDF and the page. If a card looks wrong, you can check it without opening the PDF.

**How we know it works:** the tests open the file with the real SQLite. We also imported it into Anki 2.1.66, 23.10, 24.11 and 26.11. The same deck twice adds nothing. Text from a PDF can't give Anki orders, because we escape HTML, LaTeX and sound tags.

**Code:** `anki.ts`, `sqlite.ts` and `zip.ts` in `frontend/src/tool/lib/`

### 32. Guides on their own pages

**Decision:** five short guides: PDF to Anki, NotebookLM cards to Anki, PDF to Quizlet, GroundWork next to ChatPDF, and using your own AI key. One link in the footer leads to them.

**Why:** we can't beat Adobe or Smallpdf at "chat with PDF" with a new address. These searches are smaller, and we have something to say that the pages on top don't:

| Search | What we add |
|---|---|
| PDF to Anki | A deck without an account. The five rivals we checked want one, or don't make a deck file |
| NotebookLM flashcards to Anki | NotebookLM has its own download, so you don't need the extensions that fill the results |
| PDF to Quizlet | The four steps, for free |
| ChatPDF alternative | Both sides from their own pages, and when ChatPDF fits better |
| Chat with PDF using your own API key | It works in the browser, with nothing to install or buy |

**The rules:** one search, one page. A test fails over 420 words. Facts about other tools come from their own site, with the date on the page.

**Cost:** those facts get old. Someone has to check them every few months and change the date in `pages.ts`.

**Code:** `frontend/src/tool/guides.tsx`

### 33. What search engines get

**Decision:** titles use the words people type. Each tool has its own picture for shared links. Behind the page, the build lists the same facts in the form search engines read.

**Details that matter:**
- `SITE_URL` switches all of it on. Without it, a copy of the project stays quiet.
- `npm run announce` tells Bing and Yandex about new pages within hours. DuckDuckGo and ChatGPT's search lean on Bing.
- OpenRouter lists the apps that use it, with a link. We name ourselves in each request from the real site.
- `www` leads to the plain address, so search engines see one site.

**What it can't do:** none of this puts a new site first. Links from places people trust do, and those take months.

**Code:** `frontend/scripts/prerender.mjs` and `announce.mjs`

### 34. The address is groundworkpdf.app

**Decision:** we took groundworkpdf.app, free for a year through the GitHub Student Developer Pack.

**Why this name:** groundwork.com, .app and .dev belong to others. "Groundwork" alone is a common word, and a search for "groundwork pdf" has far less in the way.

**Why .app:** Google ranks all these endings the same, so the price decides. These are the yearly prices once the free year ends:

| Name | At Name.com, where we got it | At Cloudflare |
|---|---|---|
| groundworkpdf.app | ₹2,582 | about ₹1,300 |
| groundworkpdf.tech | ₹8,610 | about ₹4,500 |
| groundwork.tech, a "premium" name | ₹1,19,590 | about ₹92,000 |

**What to remember:** it runs out on 26 December 2027. Move it to Cloudflare before then, for the lower price.

**Cost:** changing the address later would cost us the reputation it has built up with Google.

### 35. We count, but we don't watch

**Decision:** two sets of numbers. Cloudflare Web Analytics counts visits. Our own Worker keeps daily totals of what people do: PDFs opened, answers, summaries, decks, quizzes, errors, sign-ins and exports.

**Why:** without numbers we can't tell whether anyone uses the chat, or whether it fails for them. Web Analytics only sees pages. The totals show the rest.

**What we don't keep:** questions, answers, file names, or anything that links two actions to one person. The browser sends one word, such as "cards", and the table holds a day, that word and a number.

**Details that matter:**
- We read Cloudflare's script before letting it in. It touches no page text, titles, cookies or saved data, and it reports to our own address.
- It doesn't run on the sign-in return page or in the library, where the address can hold something private.
- Test copies don't count.

**Cost:** one script on the page that isn't ours. Cloudflare serves the whole site already, so we trust nobody new. Ad blockers stop it, so real visits are higher than the number.

**Where to look:** Web Analytics in Cloudflare, and `npm run stats` in `frontend/`.

**Code:** `frontend/worker/totals.ts` and `frontend/src/tool/lib/count.ts`

---

## December 2026: the library, used like a student would

We went through the library with real files, from sign-up to the last quiz question. These five choices came out of it. The smaller fixes are in the table below.

### 36. The server installs exact versions

**What happened:** on 27 December the AI in the library stopped working, in code we hadn't touched. Render had rebuilt the server, and our list of packages said "google-genai 1.0 or newer". So it installed a new major version, which calls Google at a different address. The AI model we use doesn't exist there.

**Decision:** `requirements.txt` names one version of each package, and `constraints.txt` does the same for what those packages bring along. The server we test is the server that runs.

**Details that matter:**
- We now name Google's address ourselves.
- The old tests replaced Google's whole package with a fake, so they couldn't see this. A new one goes through the real package and talks to a small server that stands in for Google.
- The page said "The server didn't answer", which sent us looking in the wrong place. Our crash replies lacked a header, so browsers threw them away. Now the page says that something went wrong on our side.

**Cost:** security fixes don't come in by themselves anymore. Someone has to raise the versions and run the tests.

**Code:** `backend/requirements.txt`, `app/crash.py` and `tests/test_live_faults.py`

### 37. A named model, a time limit and a backup

**What happened:** with the address fixed, questions in the library still hung. We used `gemini-flash-latest`, a name that Google moves to a newer model by itself. It had moved to one that thinks before it answers, and on a free key it didn't answer at all. Google's package waits forever by default, so our server and the student waited too.

**Decision:** we name two exact models. The first gets 15 seconds for a question and 45 for cards, notes or a quiz. If it's slow, busy, gone, or sends half an answer, the second one takes over.

**How we picked them:** we gave the same 4-page file to each, on a free key.

| Model | Answer | 10 cards |
|---|---|---|
| Gemini 3.5 Flash-Lite, our first choice | 4.4 s | 4.0 s |
| Gemini 3.1 Flash-Lite, the backup | 1.5 s | 2.3 s |
| Gemini 3.6 Flash | none in 20 s | 62 s |

All 30 cards named a real page.

**Details that matter:** a quota belongs to a key, so there the second key helps. A busy model is Google's trouble, and the second key would wait in the same line. So then we change the model instead.

**Cost:** when Google retires both, someone has to pick new names. The log says which model answered and how long it took.

**Code:** `ask_google` in `backend/app/ai.py`

### 38. A password next to Google

**Decision:** if you sign in with Google, you can add a password in Settings. From then on both work.

**Why:** when Google confirms that you own an address, we turn off the password it had before (decision 24). That left no way to have both, and Settings asked for a "current password" you didn't have.

**Details that matter:**
- A password you add after Google stays.
- You get an email about it, in case it wasn't you.

**Code:** `backend/app/routers/auth.py`

### 39. Your own words can be right

**The fault:** the library compared typed quiz answers letter by letter. "Gliadin and glutenin" was wrong, because the AI had written "Glutenin and gliadin".

**Decision:** three steps.

1. We ask the AI for questions with a number or one to four words as the answer.
2. Capitals, commas, "the" and "about" don't count, and a list can come in any order.
3. If your answer still counts as wrong, you can count it as right yourself.

**Why the AI doesn't mark it:** that would cost a request for each quiz, and it makes mistakes too. You have both answers in front of you.

**What stays strict:** typos. "Intermolecular" and "intramolecular" are two letters apart and mean different things.

**Also:** in a saved quiz the right answer was always the first option, because that's how the AI writes them. The options now come in a new order each time you take it.

**Code:** `backend/app/marking.py` and `frontend/src/pages/QuizPage.tsx`

### 40. A restart doesn't lock a topic

**The fault:** the server reads files and writes cards in the background. If it restarts halfway, that work is gone, but the database still said "running". The topic then refused to make cards, for good.

**Decision:** after 5 minutes of AI work, or 20 minutes for a file, we call it failed and you can try again. If the work was only slow, it finishes and corrects the note.

**Why not a queue with a server of its own:** that's a second server to pay for.

**Code:** `backend/app/stuck.py`

---

## December 2026: the second security check

We attacked the library's server on a private copy: all 56 of its addresses as a stranger, without a login, and with broken input. The stranger got "not found" for everything that belonged to somebody else. Two things needed a decision.

### 41. A PDF gets a reader of its own

**The hole:** somebody can build a PDF to do harm. A file of 100 KB kept our reader busy for 36 seconds and took 670 MB of memory. Render's free machine has 512 MB, so that one upload could stop the library for everyone.

**Decision:** a separate process reads each PDF. It gets 150 seconds of computing and 300 MB of memory. A file that needs more fails alone, and its owner reads why.

**Details that matter:**
- The reader gets the PDF and nothing else. It has no keys and no settings.
- A book of 1,360 pages took 17 seconds, so real books fit.
- The package that reads PDFs had 35 published holes in the version we used, and the one that checks logins had 15. We updated both.

**Cost:** one file at a time. If ten people upload at once, the tenth waits.

**Code:** `backend/app/pdfreader.py`

### 42. Broken input gets a sentence

**The fault:** we sent the server things that none of our pages send: an id with thirty digits, half an emoji, a name you already have. It crashed 142 times. A crash shows no secrets, but you read that something went wrong on our side, and had nothing to fix.

**Decision:** one file checks what comes in before the rest of the server sees it. It answers in words, such as "The name can have up to 200 characters."

**Details that matter:**
- A request has a maximum size, because a big one fills the memory too.
- Sign-in takes as long for an unknown address as for a known one. The difference used to tell a stranger who has an account.
- One mailbox gets up to 5 reset emails an hour from us.

**Code:** `backend/app/guard.py` and `backend/tests/test_guard.py`

---

## December 2026: the small things you notice

### 43. Seventeen rules for the look

**Where they come from:** a designer's list against sites that look machine-made. We measured 20 pages against it, on a laptop, a phone and a small phone, and then used the site on an iPhone.

| Rule | Here |
|---|---|
| Line everything up | Text, boxes and icons share one left and one right edge. The X at the end of a row used to sit 16 px too far in |
| Title and preview | Each page and each library tab has its own title, and a shared link shows a picture |
| Smooth, or none | Cards and panels follow your finger. If your device asks for less motion, things only fade |
| One kind of grey | Each grey has some of our blue in it |
| Button on one line | Buttons don't break their text. A tab says "Cards" where "Flashcards" has no room |
| Soft gradients | A fade eases out, so you can't see where it ends |
| Slash the zeros | In code and keys, a 0 can't pass for an O |
| Fade it together | A box and the dark behind it come and go in the same time |
| Readable text | The faintest text has a contrast of 4.6 to 1. The usual minimum is 4.5 |
| Use my colours | Selected text, the cursor, checkboxes and saved logins have our colours instead of the browser's |
| Keep the outline | Someone on a keyboard sees where they are, also in Windows' high-contrast mode |
| No side scroll | Nothing is wider than a 320 px screen. A wide table scrolls inside its own box |
| No thin small text | 12 px is the smallest size, and no text is thinner than normal |
| Say what's wrong | A message says what happened and what you can do |
| No jumping page | Lists keep their place free while they load |
| Coloured shadows | Shadows are dark blue ink instead of black |
| Hang the quotes | Quote marks stand outside the edge, so the words line up |

**Code:** `frontend/src/index.css`

---

## What testing changed

We used the whole tool with a small local model (qwen2 7B). It makes more mistakes than the ones we'll use, which made it a good test. Some rows come from the test in decision 27.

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
| A sentence ended in "which", because its last words were inside the source | We print those words when the sentence needs them |
| An answer that ran out of room stopped in the middle of a list | A note says it got too long |
| The library's question box cut off its own text, because it was measured behind a closed tab | A closed box stays one line high until it opens |
| On phones, the buttons under a flashcard sat below the edge of the screen | Cards and quizzes open the panel all the way |
| In a browser more than a year old, no PDF opened. The PDF reader's normal build needs newer ones | We use its build for older browsers |
| On pages stored sideways, the yellow mark landed next to the words | Marks follow the direction of the text |
| A phone scan with "Scanned by CamScanner" on each page passed for text | Stamps don't count, and the tool tells you how many pages it can't read |
| Pulling down on an iPhone reloaded the page, and the PDF was gone | That gesture is off while a PDF is open |
| Held sideways, a phone showed the answers and no PDF | It shows them next to each other |
| OpenRouter's safety filter uses the same code as a bad key, so a refused question signed you out | You stay signed in unless the key is the problem |
| While the AI was still writing a quiz, the counter said "1 of 2" | It counts up to the number you asked for |
| The tool gave you a real Anki deck, and the library a text file | Both give you the deck. Change a card, export again, and Anki updates its copy |
| Typing the name of a subject you have, instead of picking it, failed. The message sat behind the box, in the dark | It takes the one you have, and messages show inside the box |
| A file over 25 MB uploaded to the end before the server refused it | The page refuses it at once |
| A network got 10 free questions a day. On college Wi-Fi the sixth person had none, and read "You've used today's free questions" | 40 per network, and the message says it's the network |
| In India, a review at 2 am counted for the day before | A day starts at your own midnight |
| Swiping a card did nothing on an iPhone. A thumb drifts by a pixel, Safari scrolled with it and took the finger away | Once a finger heads sideways, it belongs to the card |
| A long answer started above the edge of its card, and you couldn't scroll up to it | It starts at its first line |
| On phones, a button you had tapped stayed dark | Looks for a mouse only show with a mouse |
| Notes showed a table as rows of bars | Notes have real tables |
| In a PDF table, the numbers of two columns stuck together | The newer PDF package keeps them apart |
| Text files saved on Windows came out garbled, or stayed on "Reading it now" | The library knows the three ways Windows saves them |
| Making cards right after an upload said that the topic had no files | It waits up to 45 seconds for the file |
| You signed out while a page was loading. Its answer stayed behind, and the next person to sign in within 30 seconds could see it | Signing out forgets answers on their way too |
| Signing out in one tab left the others open | All tabs sign out together |
| Before deleting a subject, the page asked about "this subject" | It names what will be gone |

---

## Earlier decisions: the study library

- **FastAPI, Postgres and React.** Chosen to build and explain a full stack, with real SQL and migrations.
- **Vectors inside Postgres.** pgvector keeps one database instead of two.
- **SM-2 for spaced repetition.** It's the method Anki's classic scheduler builds on, and it's short enough to test in full.
- **Generated items must cite the passages they came from.** The backend drops any item that cites a passage it wasn't given.

`ARCHITECTURE.md` covers these in depth.

---

## Known problems

1. **We haven't tried a real Groq key yet.** Gemma is tested for real. The Groq models ran on Cloudflare's copies, and the hand-over to Groq ran against a stand-in. We tested switching models with the companies' own error messages, copied from their docs, but not on their servers. The OpenRouter sign-in works with a real account.
2. **Scans don't work.** They need text recognition.
3. **The library doesn't confirm email addresses.** Sign-up can tell a stranger that an address has an account, so we limit it to 3 tries an hour. If somebody registers your Outlook address first, a reset email gets you in.
4. **Tests on a laptop reach the real library.** The server on your laptop and the one on Render use the same database. Neon's free plan includes copies for testing, which it calls branches.

## Still to decide

1. **Licence.** The repo has none, so nobody may legally reuse the code. MIT is the simple choice.
2. **Name.** "Groundwork" is a common word, so searching for it will be crowded. "GroundWork PDF" is easier to find.
