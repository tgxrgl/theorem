import { Glicko2 } from "glicko2";
import type { Rng, Template } from "@/problems";

export const START = { rating: 1200, rd: 350, vol: 0.06 };
/** Hand-set template ratings are decent guesses: at 350 a single answer moved them by up to 200. */
export const TEMPLATE_RD = 100;
export const PROBLEMS_PER_MATCH = 5;
export const PROVISIONAL_GAMES = 10;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round2 = (x: number) => Math.round(x * 100) / 100;

/** 60s at rating ≤800 up to 180s at ≥2200. */
export const timerMs = (rating: number) => Math.round(1000 * (60 + 120 * clamp((rating - 800) / 1400, 0, 1)));

/** 2.0 when the problem appears, 1.0 when its timer runs out. */
export const speed = (elapsedMs: number, timer: number) => 2 - clamp(elapsedMs / timer, 0, 1);

/** +5·speed right, −1·speed wrong, 0 skip: a blind guess among 6 options is worth 0 on average at any speed. */
export function points(correct: boolean | null, elapsedMs: number, timer: number): number {
  if (correct === null || elapsedMs > timer) return 0;
  return round2((correct ? 5 : -1) * speed(elapsedMs, timer));
}

export type Side = { score: number; timeMs: number };
/** 1 = a wins, 0 = b wins, 0.5 = exact tie on score and time. */
export function outcome(a: Side, b: Side): 0 | 0.5 | 1 {
  if (round2(a.score) !== round2(b.score)) return a.score > b.score ? 1 : 0;
  if (a.timeMs !== b.timeMs) return a.timeMs < b.timeMs ? 1 : 0;
  return 0.5;
}

export function unlockedTopics(rating: number): Template["topic"][] {
  const t: Template["topic"][] = ["algebra"];
  if (rating >= 1200) t.push("number_theory");
  if (rating >= 1500) t.push("combinatorics");
  if (rating >= 1800) t.push("probability");
  return t;
}

/** Topics both players have unlocked (spec §3). A bot has no unlocks of its own, so it never narrows them. */
export const matchTopics = (rating: number, opponentRating: number | null) =>
  unlockedTopics(opponentRating === null ? rating : Math.min(rating, opponentRating));

type PoolEntry = { id: string; topic: Template["topic"]; rating: number };

/** Easiest to hardest around the average rating, avoiding recently seen templates while the pool allows it. */
export function pickProblems(pool: PoolEntry[], avg: number, topics: Template["topic"][], recent: Set<string>, rng: Rng) {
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
export const expected = (player: number, problem: number) => 1 / (1 + 10 ** ((problem - player) / 400));

export function simulateBot(botRating: number, problems: { rating: number; timerMs: number }[], rng: Rng) {
  return problems.map((p) => {
    const correct = rng() < expected(botRating, p.rating);
    // harder (relative to the bot) → slower; 25%–90% of the timer with some noise
    const frac = clamp(0.25 + 0.4 * (1 - expected(botRating, p.rating)) + (rng() - 0.5) * 0.3, 0.25, 0.9);
    return { correct, elapsedMs: Math.round(frac * p.timerMs) };
  });
}

export type Rating = { rating: number; rd: number; vol: number };

function glicko() {
  return new Glicko2({ tau: 0.5, rating: START.rating, rd: START.rd, vol: START.vol });
}

/** New player rating after one match. Bot matches move rating half as much (spec §3). */
export function rateMatch(player: Rating, opponent: Rating, result: number, vsBot: boolean): Rating {
  const g = glicko();
  const p = g.makePlayer(player.rating, player.rd, player.vol);
  const o = g.makePlayer(opponent.rating, opponent.rd, opponent.vol);
  g.updateRatings([[p, o, result]]);
  const delta = p.getRating() - player.rating;
  return { rating: player.rating + (vsBot ? delta / 2 : delta), rd: p.getRd(), vol: p.getVol() };
}

/** New problem rating: each attempt is a game the player wins by answering correctly. */
export function rateProblem(problem: Rating, player: Rating, solved: boolean): Rating {
  const g = glicko();
  const pr = g.makePlayer(problem.rating, problem.rd, problem.vol);
  const pl = g.makePlayer(player.rating, player.rd, player.vol);
  g.updateRatings([[pl, pr, solved ? 1 : 0]]);
  return { rating: pr.getRating(), rd: pr.getRd(), vol: pr.getVol() };
}
