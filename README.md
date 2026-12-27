# llm-tradeoffs

**Where does one LLM architecture stop being the right one?** Describe a workload and see six designs side by side: what they cost, how long they take, what can go wrong, and the exact point where another one takes over.

![Growing traffic crossing from cached context to a cheap model first to retrieval](public/og.png)

Try it: `npm ci && npm run dev`, then open <http://localhost:3000>.

The map shows which design is cheapest for every combination of traffic and document size, given your limits. Move any slider and the borders move. **Play growth** follows one workload as it gets 3,600 times busier: cached context first, a cheap model from about 6,000 requests a month, retrieval from about 166,000. Film: [desktop](naytto/growth-desktop.mp4), [phone](naytto/growth-iphone.mp4).

| Design | In one line |
| --- | --- |
| Long context | Send everything with every request |
| Cached context | The same prompt, the repeated part read back at a discount |
| Batch | The same prompt at half price, within 24 hours |
| Retrieval (RAG) | Search an index, send only what matches |
| Cheap model first | A check escalates doubtful answers to the main model |
| Agent loop | The model looks things up step by step |

## What it does that other calculators do not

I looked at the existing ones on 22 December 2026 before building.

| Tool | What it answers | What it leaves open |
| --- | --- | --- |
| [beforeyouship](https://beforeyouship.dev/docs) | You pick one of seven app types; it ranks **models** by monthly cost, with retries, caching and batch. Shows the retry rate at which two models swap places. | Which **architecture** to pick in the first place: the type is an input |
| [Prompt Cache Lab](https://github.com/Forgesaroj/prompt-cache-lab) | When caching pays off, with dated sources and share links | One technique. Its own README excludes minimum cacheable length and batch |
| [LLM-BreakEven](https://github.com/gour835/LLM-BreakEven) | Savings from caching, batch or a cheaper model of the same vendor | No retrieval or agent loop; needs a server, a model call and an email address to share |
| [Precision AI Academy](https://precisionaiacademy.com/llm-price-calculator), [Token Ledger](https://waqasmir89.github.io/AI-Calculator/) | Tokens times price for many models | The cache hit rate is something you have to guess |

This one treats the architecture as the answer, not the input:

- six designs on **one** workload, with your limits on waiting time and accuracy deciding who may compete
- the borders between them, as a map and as curves, and a list of what would change the answer
- the cache hit rate **derived** from traffic, cache lifetime and how often documents change
- wrong answers and the upkeep of extra components counted as cost
- every number opens into the calculation that produced it, with a link to the price and the day it was read
- the result leaves as a decision record with the conditions for revisiting it

The search covered the web and GitHub, not every product behind a login, so "I found none" is as far as the claim goes.

## What is known and what is guessed

**From the vendors, with source and date:** prices, cache prices and minimums, price steps, context windows, batch discount and window. They live in [`src/data/prices.json`](src/data/prices.json). `npm run prices:check` compares every one with the vendors' own pages.

**Guessed:** accuracy, retrieval recall, share of mistakes caught, agent steps, thinking tokens, upkeep and *every* speed. Vendors publish no speeds beyond words like "Fast". They are labelled as estimates in the interface and are meant to be overwritten.

One consequence worth knowing: with Claude Haiku 5.5 at a twentieth of Sonnet 5.6's price, "cheap model first" wins large parts of the map. That rests on the check catching mistakes. Lower *cheap mistakes caught* and watch it retreat.

The kink at 100,000 tokens is real: Haiku 5.5 charges five times more for the whole request above that size.

## How the numbers are made

- **Cache hits.** Requests arrive at random at rate *a* per cached prompt, document updates at rate *u*. A request hits when the previous one was within the cache window *t* and nothing changed in between: `a / (a + u) x (1 - e^-(a + u)t)`. The cheapest window on offer is chosen. A test checks the formula against a simulation.
- **Cheap model first.** Hard questions are hard for both models, so escalation closes only part of the gap: `cheap + caught x (main - cheap)`. It can never beat the main model.
- **Agent loop.** Every step resends the history. With caching, the past is a read and only the newest step a write.
- **Verdict.** Lowest total cost among the designs that meet every limit. A tie goes to the simpler one.

Not included: retries, rate limits, slow outliers, taxes, negotiated discounts, tokenizer differences between vendors, and combinations such as batch with caching.

## A real workload

*Reading receipts* comes from an unpublished benchmark behind a receipt vault I run. Token counts are derived from its synthetic images (28 x 28 pixel patches, the published rule), its prompt and its correct answers. No personal data. Its accuracy is still a placeholder, because the benchmark has not had a paid run yet.

At 2,000 receipts a month the tool's answer is unglamorous: caching saves about two dollars, and anything cleverer costs more to look after than it saves.

## Built as

- `src/engine`: the calculation, plain TypeScript with no framework and no I/O
- `src/ui`, `src/app`: React on Next.js, exported as static files

**Why Next.js on Vercel.** The page has to be readable before any script runs, so the default scenario is rendered at build time. Everything after that happens in the browser. A static export means no functions, no cold starts and nothing metered except traffic, and the same files run on any host. Vue with Vite would work as well; on Vercel, Next.js needs no configuration.

Scenarios are stored after the `#` in the address, which browsers do not send to servers. There is no tracking, no API key and no model call.

```bash
npm ci
npm run dev
npm run verify        # types, unit and property tests, build, browser tests
npm run prices:check  # compare prices with the vendors' pages
```

Typeface: [Archivo](https://github.com/Omnibus-Type/Archivo), SIL Open Font License 1.1, served from the page itself. Not affiliated with Anthropic, OpenAI or Google.

Publishing: [docs/JULKAISU.md](docs/JULKAISU.md) (in Finnish). Colours and interaction: [docs/DESIGN.md](docs/DESIGN.md).

## How this was built

Built with Claude Code, under my direction. MIT licensed.
