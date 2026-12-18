# Theorem

**Ranked 1v1 math races.** Two players get the same five kinds of problem. Fast, correct answers score the most, and the result moves both players' ratings.

**[Play it live](https://theorem-jade.vercel.app)** · [How problems work](docs/problems.md) · [Design spec](docs/spec.md)

![A match in progress: problem 3 of 5 with six answer options, a countdown, and the opponent's progress at the top](docs/match.png)

Theorem is inspired by MCSR Ranked, chess.com and Codeforces, and made for people who like competition-style math more than mental arithmetic.

## Features

- **Live matches.** Each player works at their own pace and sees how far the opponent has got, but not whether they were right.
- **Skill-based matchmaking.** The search starts near your rating and widens. After two minutes without an opponent, you play a bot.
- **Glicko-2 ratings** for players and for problems, so difficulty adjusts to real results.
- **Generated problems** in algebra, number theory, combinatorics and probability. Topics unlock as your rating grows.
- **Wrong answers based on real mistakes**, such as a flipped sign or an off-by-one.
- **Profiles and a leaderboard**, with rating graphs, match history and an anonymous mode.

## Scoring

| Answer | Points |
|---|---|
| Right | +5 × speed |
| Wrong | −1 × speed |
| Skip | 0 |

Speed falls from 2 to 1 as the problem's timer runs down. With six options, a blind guess is worth 0 on average, so guessing doesn't pay.

## Tech stack

| Part | Built with |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Math | KaTeX, rendered on the server |
| Database and sign-in | Supabase (Postgres) |
| Tests | Vitest, with PGlite running real Postgres in memory |
| Hosting | Vercel |

Some decisions worth a look:

- **Answers stay on the server.** The browser gets the correct options only after the match ends, and it can't read the database tables directly.
- **Match results are saved atomically.** One Postgres function writes the scores and every rating change together, exactly once.
- **No background jobs.** Timeouts, forfeits and results are worked out whenever a player's page next checks the match.

## Getting started

You need [Node.js](https://nodejs.org) 22.13+ or 24.

```bash
git clone https://github.com/tgxrgl/theorem.git
cd theorem
npm install
```

### Try it without an account

```bash
npm run dev:fake
```

This runs the site on a temporary local database. The terminal prints a line for each of two test players. Open http://localhost:3000, paste one into the browser console and reload to sign in. For the second player, use http://127.0.0.1:3000.

### Run it with Supabase

1. Create a free [Supabase](https://supabase.com) project.
2. In its SQL editor, run [`supabase/schema.sql`](supabase/schema.sql), then [`supabase/002_pvp.sql`](supabase/002_pvp.sql).
3. Under **Authentication → URL Configuration**, set the site URL to `http://localhost:3000` and add `http://localhost:3000/**` to the redirect URLs.
4. Copy `.env.example` to `.env.local` and fill in the project URL and keys.
5. Run `npm run dev` and open http://localhost:3000.

Google sign-in is optional. Its button appears once the Google provider is switched on in Supabase.

## Tests

```bash
npm test
```

The tests cover scoring, ratings, problem generation over many random seeds, and full two-player matches against the real database schema.

## Project structure

```
src/app/         pages and server actions
src/components/  match screen, queue, rating graph
src/lib/         match rules, matchmaking, ratings, database access
src/problems/    problem generator and public sample templates
supabase/        database schema and migrations
test/            database tests and the local Supabase stand-in
docs/            design spec and how problems work
```

## About the problem pool

The live site uses a private set of problem templates, because the code for a template shows how to work out its answer. This repository includes three samples, so a copy you run yourself will repeat problems. [How problems work](docs/problems.md) explains how they're written and picked.

## License

[MIT](LICENSE)
