import { Glicko2 } from "glicko2";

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
