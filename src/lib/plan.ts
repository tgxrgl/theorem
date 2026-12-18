import { buildProblem, type Rng, type Template } from "@/problems";
import { timerMs } from "./game";

// Server-only (it builds problems, so it knows the answers): what match two players get, with no database
// and no hidden randomness. The caller loads the pool and recent templates and stores the result.

/**
 * One problem of a match. Both sides get the same template, rating and timer, but their own seed, so a
 * problem passed on by a second account shows the method and not the answer. Matches from before that
 * have a single `seed` for both sides.
 */
export type Slot = { templateId: string; rating: number; timerMs: number } & ({ seeds: [number, number] } | { seed: number });

/** The seed side 0 or 1 plays this problem with. */
export const seedOf = (slot: Slot, side: number) => ("seeds" in slot ? slot.seeds[side] : slot.seed);
export type BotAnswer = { correct: boolean; elapsedMs: number; choice: number };
export type PoolEntry = { id: string; topic: Template["topic"]; rating: number };
export type MatchPlan = { problems: Slot[]; bot: { rating: number; answers: BotAnswer[] } | null };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * The five problems for a match, and the bot's rating and answers when there is no opponent.
 * `build` is only swapped in tests, to plan from a made-up pool.
 */
export function planMatch(
  me: { rating: number },
  opponent: { rating: number } | null,
  pool: PoolEntry[],
  recent: Set<string>,
  rng: Rng,
  build: (templateId: string, seed: number) => { answerIndex: number } = buildProblem,
): MatchPlan {
  const other = opponent?.rating ?? me.rating - rng() * 100; // the bot is at or a bit below your level
  const topics = unlockedTopics(opponent ? Math.min(me.rating, opponent.rating) : me.rating); // a bot has no unlocks of its own

  const seed = (id: string) => {
    for (;;) {
      const n = Math.floor(rng() * 2 ** 31);
      try {
        build(id, n); // rare seeds give duplicate fraction options: draw again
        return n;
      } catch {}
    }
  };
  const problems: Slot[] = pickProblems(pool, (me.rating + other) / 2, topics, recent, rng).map((p) => ({
    templateId: p.id,
    seeds: [seed(p.id), seed(p.id)],
    rating: p.rating,
    timerMs: timerMs(p.rating),
  }));
  if (opponent) return { problems, bot: null };

  const answers = problems.map((p) => {
    const chance = expected(other, p.rating);
    const correct = rng() < chance;
    // harder (relative to the bot) → slower; 25%–90% of the timer with some noise
    const frac = clamp(0.25 + 0.4 * (1 - chance) + (rng() - 0.5) * 0.3, 0.25, 0.9);
    const { answerIndex } = build(p.templateId, seedOf(p, 1)); // the bot is always side 1
    const choice = correct ? answerIndex : (answerIndex + 1 + Math.floor(rng() * 5)) % 6;
    return { correct, elapsedMs: Math.round(frac * p.timerMs), choice };
  });
  return { problems, bot: { rating: other, answers } };
}

function unlockedTopics(rating: number): Template["topic"][] {
  const t: Template["topic"][] = ["algebra"];
  if (rating >= 1200) t.push("number_theory");
  if (rating >= 1500) t.push("combinatorics");
  if (rating >= 1800) t.push("probability");
  return t;
}

/** Easiest to hardest around the average rating, avoiding recently seen templates while the pool allows it. */
function pickProblems(pool: PoolEntry[], avg: number, topics: Template["topic"][], recent: Set<string>, rng: Rng) {
  const picked: PoolEntry[] = [];
  for (const offset of [-200, -100, 0, 100, 200]) {
    const unlocked = pool.filter((p) => topics.includes(p.topic));
    const unused = unlocked.filter((p) => !picked.includes(p));
    const open = unused.length ? unused : unlocked; // only repeats without the private pool
    const fresh = open.filter((p) => !recent.has(p.id));
    const from = fresh.length ? fresh : open;
    // nearest few by rating, random among them so the same rating doesn't always give the same template
    const near = [...from].sort((a, b) => Math.abs(a.rating - avg - offset) - Math.abs(b.rating - avg - offset)).slice(0, 3);
    picked.push(near[Math.floor(rng() * near.length)]);
  }
  return picked.sort((a, b) => a.rating - b.rating);
}

/** Elo/Glicko expected score of a player against a problem: the bot's chance to get it right. */
const expected = (player: number, problem: number) => 1 / (1 + 10 ** ((problem - player) / 400));
