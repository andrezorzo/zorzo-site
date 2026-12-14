---
doc_key: notes-on-the-site-en
title: Notes on the site
kind: post
lang: en
authority: 2
source_url: https://zorzo.dev.br/blog/notes-on-the-site/
updated: 2026-12-09
reviewed_by_owner: true
---
# The gate

Every question passes the gate before it reaches a model.

The gate fails closed.

# The answer

The answer cites its passages, as the [code](https://github.com/andrezorzo/zorzo-api) shows.

# What I measured

The page reads its numbers from `zorzo-site/src/components/Results.astro:42`, never from the prose.

> **Note:** a measurement that misses its target says so, in the same table.

Each round runs the same questions against every candidate, so two rounds compare line by line.

A round that fails to measure a candidate shows the gap instead of a guess.

The route stage asks which tool answers a question; the answer stage asks what the answer says.

The judge reads each answer against the passages it cites and marks what they don't support.

Every number keeps the commit and the models config it ran on, so a later reader can run it again.

Latency is the median and the 95th percentile of the requests that succeeded, in milliseconds.

A failure is counted by its kind: rate limited, timed out, empty, off the schema or other.

The eval set is versioned with the corpus, so a number always names the questions it answered.

Nothing here is averaged across rounds: each table is one round, as it ran.

When a candidate wins on quality and loses on cost, both show, and the choice is written in the post.

The tables scroll inside their own box on a phone, so the prose keeps the screen's width.
