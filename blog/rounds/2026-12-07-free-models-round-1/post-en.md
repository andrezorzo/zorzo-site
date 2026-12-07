---
title: "Which free models answer the questions: round 1"
date: 2026-12-07
lang: en
reviewed_by_owner: false
---
# What I measured

The assistant on this site runs every question through a few steps, and each step calls a language model.
**Route** decides what the question is about and whether to answer it (the same step also judges the
passages it found, rewrites a follow-up question and picks tools). **Answer** writes the reply from the
passages. **Judge** checks each claim of the reply against those passages before it is shown. Each step has
a chain of models: free models first, and one paid model at the end, with a daily cap, for when the free ones
are rate-limited or down.

Until this round, the order of each chain came from quick checks. This round measured it, one step at a time,
from December 3 to December 6, 2026 (UTC).

Each step had the same nine free candidates, from three providers:

- Groq: `gpt-oss-20b`, `gpt-oss-120b` and `qwen3.8-27b`.
- Google AI Studio: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` and `gemma-4-31b-it`.
- OpenRouter: `gemma-4-31b-it:free`, `ernie-5.5-flash-preview:free` and `openrouter/free` (a router that
  picks a different free model for each call).

Every candidate went through two stages:

1. **A probe.** Every call the step makes, in English and in Portuguese. A candidate passes when each call
   answers valid at least once in each language and at most a fifth of its calls fail. A probe shows the model
   can do the job; it doesn't show how reliable it is.
2. **A measured run.** A candidate that passed ran alone in its step, with no paid model behind it, over the
   eval questions that exercise that step, in both languages. A rate limit, a timeout, an empty answer or a
   reply that breaks the expected format counts against it. The other steps kept the production chain, so a
   candidate is not judged on another step's failures.

The rerank step, which reorders the passages, has no candidate: no free remote reranker is allowed to serve
visitors, so it stays on the local model, and nothing was measured there.

The tables below come straight from the results files the eval wrote, one per step and candidate; no number
in them was typed by hand. They hold no question or answer text.

# What the numbers say

**Route.** Four candidates passed the probe: the three Groq models and `gemini-3.5-flash-lite`. None of them
met every target, so no route model is good enough on its own yet. `gpt-oss-20b` came closest: it refused
what it should refuse in both languages, missing one target in Portuguese, and it failed the fewest calls by
far. The others accepted too many questions they should have declined.

**Answer.** Six candidates passed the probe. Both `gpt-oss` models met every target with no failed call;
`gemini-3.1-flash-lite` and `qwen3.8-27b` met them too, with a few failed calls and higher latency.
`openrouter/free` met the targets on the few cases it answered, but failed many calls with empty answers.
`gemini-3.5-flash-lite` missed faithfulness in Portuguese.

**Judge.** Four candidates passed the probe: the three Groq models and `gemini-3.1-flash-lite`. The Groq
models met the target; `gemini-3.1-flash-lite` had no Portuguese claim judged, so it has no result there.

OpenRouter's free Gemma and ERNIE, and Google's `gemma-4-31b-it`, failed the probe in every step, mostly on
rate limits, timeouts and empty answers. `openrouter/free` passed it only in answer, `gemini-3.1-flash-lite`
failed it only in route (timeouts) and `gemini-3.5-flash-lite` only in judge (rate limits).

# The chosen order

- **Route:** `gpt-oss-20b`, `gpt-oss-120b`, `qwen3.8-27b`, `gemini-3.5-flash-lite`, then the paid model.
- **Answer:** `gpt-oss-120b`, `gpt-oss-20b`, `gemini-3.1-flash-lite`, `qwen3.8-27b`, then the paid model.
- **Judge:** `gpt-oss-120b`, `gemini-3.1-flash-lite`, `gpt-oss-20b`, `qwen3.8-27b`, then the paid model.

The rule I planned was: a model that meets every target ranks above one that misses any; then fewer failed
calls first; then the step's main quality metric; then latency. And if the top two share a provider, the best
model of another provider moves to second, so one provider's rate limit can't stop a step.

Judge follows that rule as written: `gpt-oss-120b` did better in Portuguese than `gpt-oss-20b`, and
`gemini-3.1-flash-lite` moves to second for the provider spread. In route and answer I departed from it, on
purpose:

- **Rate limits are a quota, not the model.** Groq's free limits are per model, and this round ran step after
  step on one key, so some Groq models hit their daily quota mid-run. In route, all of `gpt-oss-120b`'s
  failures were rate limits, so it ranks above `qwen3.8-27b`, which also timed out and broke the format.
- **Google stays in every chain, but not always second.** Each Groq model has its own quota, so two Groq
  models in a row don't share one limit, and Google in each chain still covers a Groq outage. In route,
  `gemini-3.5-flash-lite` refused far too little to sit right behind the first model, where it would take
  every question the first one can't.
- **In answer, latency was too thin a tie-break.** The two `gpt-oss` models tied on failed calls and
  faithfulness; the rule would pick `gpt-oss-20b` by 74 ms of latency, but `gpt-oss-120b` got more of the
  reference questions right in both languages.

The answer order is the weakest call in this round, since the numbers are close; the next round will test it.

# The paid model at the end

The paid model at the end of every chain changes from `mistral-small-24b` to `gpt-oss-120b`, on OpenRouter.
Before the round, I ran the whole eval set with every step on one paid model, for three cheap candidates.
`gpt-oss-120b` left far fewer questions in search-only mode than the other two, at a price per token in the
same range, though a full run cost more with it, since it reasons before it answers. It is still a fallback: the free chain runs first, and a paid model only answers when the free
ones can't, within the daily cap. Whether a paid model should go first is a question for the next full run.

# Caveats

- **Many cases were not measured.** Free tiers answer with rate limits, and a case where any step or the
  eval's own judge got no answer counts in no metric. Some cells rest on a handful of cases, and a few on
  none, so a small difference between two models means little.
- **One round, one key, several days.** The steps ran on different days, so each met a different state of
  the providers' daily quotas. The eval's judge also runs on Groq, so it shared those quotas.
- **A snapshot.** Free models and their limits change. Each later round, such as a new free model or a new
  provider, is a new post; this one stays as it is.
- **What the round didn't cover.** The route step now also picks the tools a question needs; this round
  didn't measure that call. The next full run with the new order does, and it decides whether this order
  ships.
