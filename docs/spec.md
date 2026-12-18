# Theorem — v1 spec

Theorem is a ranked 1v1 math racing site. Two players get the same five kinds of problem and solve them at their own pace. Speed and accuracy decide the winner, and the result moves both players' Glicko-2 ratings. Inspirations: MCSR Ranked (live races), chess.com (ratings, profiles), Codeforces (time-weighted scoring, A→E difficulty).

Audience: mostly high school students who like math or competitions. It is not mental arithmetic, and it is not university-level, except at the very top.

Project type: a personal portfolio project, open source under the MIT license.

---

## 1. Match

- **Format:** live 1v1, 5 problems. Both players get the same templates, ratings and timers, but each gets their own numbers (seeds), so their answers differ.
- **Pace:** each player moves through the problems independently. You never wait for your opponent between problems.
- **Order:** easiest to hardest. Problem ratings target the players' average rating at offsets of −200, −100, 0, +100 and +200.
- **Timer per problem:** grows with the problem's rating, from 60s (800 and below) to 180s (2200 and above). Worst case 15 min, typically 5–8 min.
- **Answers:** multiple choice with exactly 6 options, one submission or a skip per problem. Correctness is hidden until the match ends.
- **Opponent progress:** you see which problem your opponent is on (for example "3/5"), never whether they were right. You can hide it in settings.
- **Finishing early:** you may leave once you've finished all 5. The result arrives in your match history when your opponent finishes or times out. You can't queue ranked again until your last match is settled.

### Scoring

```
speed  = 2.0 − elapsed / timer        // 2.0 at reveal → 1.0 at timeout, continuous
correct: +5 × speed
wrong:   −1 × speed
skip:     0
```

- With 6 options, a random guess has an expected value of 0 at any speed, so guessing never pays.
- Elapsed time is measured from server timestamps to the millisecond. Scores are shown to 2 decimals.
- **Winner:** the higher total score. Ties go to the player with the lower total answer time. An exact tie on both is a draw, which should practically never happen.

### Disconnects and quitting

- A dropped player has **30 seconds** to rejoin. Their problem timer keeps running. After 30 seconds the match is a forfeit and counts as a loss.
- Quitting counts as a loss.
- **Free cancel:** leaving before submitting any answer cancels the match with no rating change for either player. Each player gets at most **3 free cancels per day**; after that it's a normal forfeit.

## 2. Ratings

- **System:** Glicko-2 (use an existing library, not a hand-rolled one).
- **Start:** 1200. Shown with a "?" (provisional) until it settles, after about 10 games.
- **No cap.** A top v1 player would sit around 2500, but nothing enforces that.
- **Rating input:** win, loss or draw only. The score margin is ignored.
- **Problem ratings:** every attempt is a Glicko game between the player and the problem template. A correct answer is a player win; a wrong answer or a skip is a problem win. Templates start at a hand-set rating.

## 3. Matchmaking

- The search window starts at ±100 rating and widens to **±300 over 2 minutes**.
- After 2 minutes with no opponent, you're matched against a **bot**:
  - It shows as "Anonymous" during the match and is revealed as a bot at the end.
  - Its rating is at or slightly below yours.
  - On each problem it's correct with the probability Glicko gives for its rating against the problem's rating. When wrong, it picks one of the mistake-based wrong options. Its answer times are realistic and grow with difficulty.
  - Rating change is **half** the normal change, in both directions.
- **Topics:** a match only uses topics that **both** players have unlocked.
- **No repeats:** a template doesn't reappear for a player within their last 3 matches.

## 4. Problems

- **Source:** v1 uses only private templates. Outside or hand-written hard problems come after v1.
- **Template:** a TypeScript function (seed → problem) that returns:
  - the problem text in LaTeX, rendered with KaTeX
  - the correct answer
  - 5 wrong options, each built from a named common mistake (off-by-one, sign error, missed case, and so on)
  - a starting rating
- **Look-alike options:** all 6 options share the same format and a similar size, so none can be ruled out at a glance.
- **Tests:** every template runs over many seeds, checking that the answer is correct, the 6 options are distinct, and the options look alike.
- **Authoring:** Claude drafts templates; the owner checks the math.
- **v1 range:** problem ratings from about 800 to 2200.
- **v1 pool:** about 50 templates.

| Topic | Unlocks at | v1 templates |
|---|---|---|
| Algebra | start | 26 (players below 1200 only get algebra, so it needs enough for 4 matches without repeats) |
| Number theory | 1200 | 10 |
| Combinatorics | 1500 | 9 |
| Probability | 1800 | 5 |
| Geometry | 1800 | after v1 (needs diagrams) |

- **Open source vs answer leaks:** public templates would reveal their answer formulas, so the template pool stays out of the public repo: git ignores `src/problems/pool/`. The public repo ships 3 sample templates plus [a write-up](problems.md) of how problems are built and selected, for curious devs and top players.

## 5. Anti-cheat (v1)

- Calculators are allowed.
- Answers are checked on the server. The correct answer never reaches the client before the round ends.
- Each player gets their own numbers for the same templates. Players move at their own pace, so a second account could otherwise skip ahead and pass on the exact problems, and their answers, before the main account's timers start. Passing on a problem now only reveals the method. Because of this, the results show whether the opponent was right on each problem, but not which option they picked.
- The client reports time away from the tab for each problem (`visibilitychange`). If a player was away for more than 15 seconds and then answered correctly, the problem is flagged in the database.
- **v1 records flags silently.** No admin page, no bans, no appeals yet. The ban and appeal system comes later, built on this data.

## 6. Accounts and privacy

- An account is required (Supabase sign-in: Google or email). There is no guest play.
- **Usernames:** unique, 3–20 characters (letters, digits, underscore), and fixed in v1.
- **Anonymous mode:** opponents see "Anonymous" instead of your name and rating. Your progress is still shown to them if they've enabled it. Because real players can be anonymous, an "Anonymous" opponent doesn't give the bot away.
- **The leaderboard and profiles always show your real username and rating.** On profiles, matches against an anonymous player show the opponent as "Anonymous", and matches you played anonymously are visible only to you (otherwise comparing two profiles would reveal you).

## 7. v1 pages

1. Sign in
2. Play: a queue button, which shows "Waiting for last match result…" while a match is pending
3. Match screen: the problem, 6 options, skip, the timer, the opponent's progress
4. Results: each answer (right or wrong, time, points), the final score, the rating change, and the bot reveal if it was a bot
5. Profile: rating, rating graph, match history (public)
6. Leaderboard: global top 100 plus your own rank

**Not in v1:** friends, chat, direct challenges, unrated practice, emails and notifications, analytics, payments, illustrations, geometry, an admin page and bans.

## 8. Look and feel (provisional)

- Inspired by the green aesthetic of *The Guy She Was Interested in Wasn't a Guy at All*. All original: no characters, screenshots, logo or title from the show anywhere, the README included.
- Light and airy: a mint-white background, sage to leaf greens, one coral accent used only for the timer and the submit moments, rounded friendly type, clean math text.
- v1 gets its style from colour, texture, type and simple SVG. Illustrations come later.
- Desktop first, fully playable in mobile browsers (Chrome, Firefox, DuckDuckGo and others).
- **The palette is not final.** The owner will tweak it after seeing it and will flag changes first.

Starting tokens, to be tuned on screen:

| Token | Value |
|---|---|
| `bg` | `#F4FAF6` |
| `sage` | `#A8C3A0` |
| `leaf` | `#3F7D4E` |
| `ink` | `#1F2E25` |
| `accent` (coral) | `#F08A7E` |

## 9. Stack

- Next.js and TypeScript, hosted on the Vercel free tier.
- Supabase free tier: Auth and the database. Pages poll the server every 2–3 seconds for live updates; Supabase Realtime can replace that if polling ever gets too slow or costly. Answers are checked and scored in Next.js server actions using Supabase's secret key, so the tables with matches and answers are unreadable from the browser.
- KaTeX for the math.

## 10. Build order

1. **A full match against the bot:** sign-in, the 5-problem match screen, scoring, Glicko ratings, about 10 algebra templates.
2. **Live player-vs-player:** matchmaking queue, Realtime progress, reconnects, forfeits, free cancels.
3. **Profile and leaderboard.**
4. **The full template pool:** about 50 templates across 4 topics.
