# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Mostly high school students who like math or math competitions. They play ranked 1v1 races alone, usually on a desktop browser, sometimes on a phone. Speed and accuracy both count, so the main job of the interface is to get out of the way while someone thinks under a timer.

## Product Purpose
Theorem is a ranked 1v1 math racing site. Two players get the same five kinds of problem, from easiest to hardest, each with their own numbers, and solve them at their own pace. Faster right answers score more, and each result moves both players' Glicko-2 ratings. Success means close, fair races that make players want to queue again and track their rating over time.

## Positioning
Live head-to-head races with chess-style ratings, for real competition math. It isn't mental arithmetic, and it isn't university-level math. Inspirations: MCSR Ranked (live races), chess.com (ratings, profiles) and Codeforces (time-weighted scoring, A→E difficulty).

## Operating Context
- **Pages in v1:** sign in, play (the queue), the match screen, results, profile (rating graph and match history), leaderboard, privacy policy.
- **Calculators are allowed** during a match.
- **Live updates** come from polling the server every 2–3 seconds.
- **The opponent's progress** shows which problem they're on, never whether they were right. Players can hide it.

## Capabilities and Constraints
- **Match rules:** 5 multiple-choice problems with exactly 6 look-alike options each, one submission or skip per problem. Each problem's timer runs from 60s to 180s depending on its rating.
- **Scoring:** correct answers earn +5 × speed and wrong answers lose 1 × speed. Correctness stays hidden until the match ends.
- **Math rendering:** KaTeX.
- **Stack:** Next.js and TypeScript on Vercel, with Supabase for auth and the database.
- **Phones:** desktop first, but fully playable in mobile browsers (Chrome, Firefox, DuckDuckGo and others).
- **Accounts:** an account is required, and usernames are fixed in v1. Anonymous mode hides your name and rating from opponents.
- **Not in v1:** friends, chat, challenges, unrated practice, notifications, illustrations, geometry and an admin page.
- **Source of truth:** the full spec is `docs/spec.md`. Its design decisions are binding: ask the owner before changing one.

## Brand Commitments
- **Name:** Theorem.
- **Inspiration:** the green aesthetic of *The Guy She Was Interested in Wasn't a Guy at All*. Everything is original: no characters, screenshots, logo or title from the show anywhere, the README included.
- **Mood:** light and airy, with rounded, friendly type and clean math text. One coral accent, used only for the timer and the submit moments.
- **Provisional palette:** the palette is not final. The owner will tweak it after seeing it on screen and will flag changes first. Tokens live in `src/app/globals.css`.
- **Style without illustrations:** v1 gets its style from colour, texture, type and simple SVG. Illustrations come later.

## Evidence on Hand
- **Screenshot:** `docs/match.png`.
- **Problem write-up:** `docs/problems.md` explains how problems are built and chosen.
- **What doesn't exist yet:** no testimonials, user counts or press. Don't invent any.

## Product Principles
- **Fair before flashy:** nothing on screen may hint at a correct answer, or at the opponent's correctness, before the match ends.
- **Every second counts:** the match screen stays calm and fast, so attention stays on the problem and the timer.
- **Readable math:** problems and options are clear and alike in format and size, on desktop and on phones.
- **Honest results:** results show each answer, its time and points, the rating change, and whether the opponent was a bot.

## Accessibility & Inclusion
Fully playable on phones. Text colours must pass WCAG AA (`coral-dark` exists for coral text on white). Timer and progress have accessible roles and labels.
