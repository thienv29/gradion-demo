# Decisions

## Next.js + SQLite

I chose Next.js because one process can serve UI, API routes, cookies, and local assets. AI initially suggested a separate React + Express split, but that would add wiring without improving the assessment signal. Cost: API routes are coupled to the app runtime.

## SQLite instead of JSON files

I chose SQLite because duplicate-call prevention and retry state need transactions. AI suggested JSON files with a write lock, which can work, but edge cases around overlapping writes are easy to get subtly wrong. Cost: reviewers need a Node version with `node:sqlite`.

## Separate status and step_state

The app keeps `status` as completed progress and `step_state` as current execution health. AI first collapsed this into one enum. I pushed back because a refresh mid-step needs to show both "characters are done" and "portraits are running." Cost: two fields must stay in sync.

## Transaction before Gemini call

The server marks a step as `RUNNING` inside `BEGIN IMMEDIATE` before calling Gemini. AI suggested guarding duplicate clicks in the button only. That is unsafe because refreshes and second tabs bypass it. Cost: failed external calls need explicit failed-state cleanup.

## Polling over SSE

The UI polls while a step is running. AI suggested WebSockets for live updates, but the spec lists real-time updates as a bonus. Polling is enough for this local app and keeps one-command startup boring. Cost: progress can lag by a couple seconds.

## Gemini Interactions API over manual REST

The plan uses the JS SDK Interactions API because the notebook is built around `previous_interaction_id`. AI suggested pure REST to avoid a dependency, but that would make the newest API surface harder to map and debug. Cost: one SDK dependency.

## One more day

I would add attempt history per step, visible in the project detail page. It would make retries and Gemini failures easier to audit without changing the core pipeline.
