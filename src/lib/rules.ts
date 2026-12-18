import { outcome as decide, points, PROBLEMS_PER_MATCH, rateMatch, rateProblem, START, TEMPLATE_RD, type Rating } from "./game";
import type { MatchData, MatchState, SideRow } from "./match";
import type { Slot } from "./plan";

// The match rules of spec §1–2, with no database and no clock: each function gets the match as loaded
// and the time, and says what should happen. match.ts loads, applies the answer, and loops.

const REJOIN_MS = 30_000;
const FREE_CANCELS_PER_DAY = 3;
const AWAY_FLAG_MS = 15_000;
const BOT_RD = 50;

/** One answer from either kind of side, a player's stored row or a bot's planned one. */
export type SideAnswer = { idx: number; choice: number | null; correct: boolean | null; elapsedMs: number; points: number };

/**
 * A side's answers so far, by problem order. A bot's answers count once their time has passed since the
 * match started; `now` defaults to the end of time, which gives all of them.
 */
export function sideAnswers(m: MatchData, s: SideRow, now = Infinity): SideAnswer[] {
  if (!s.bot) {
    return m.answers
      .filter((a) => a.side === s.side)
      .sort((a, b) => a.idx - b.idx)
      .map((a) => ({ idx: a.idx, choice: a.choice, correct: a.correct, elapsedMs: a.elapsed_ms, points: a.points }));
  }
  let left = now - Date.parse(m.started_at);
  const done: SideAnswer[] = [];
  for (const [idx, b] of s.bot.entries()) {
    if ((left -= b.elapsedMs) < 0) break;
    const { timerMs } = m.problems[idx];
    done.push({ idx, choice: b.choice ?? null, correct: b.correct, elapsedMs: b.elapsedMs, points: points(b.correct, b.elapsedMs, timerMs) });
  }
  return done;
}

/** How many problems this side has finished by now. */
export function progress(m: MatchData, s: SideRow, now = Date.now()): number {
  if (!s.bot && !s.player_id) return PROBLEMS_PER_MATCH; // a deleted account can't hold up the other player
  return s.bot ? sideAnswers(m, s, now).length : s.current;
}

export type Step =
  | { kind: "none" } // nothing to change
  | { kind: "drop"; side: SideRow } // gone for more than 30s: see `leaving`
  | { kind: "settle" } // everyone is done
  | { kind: "show" } // start the player's current problem and its timer
  | { kind: "seen" } // the player is still here
  | { kind: "timeout"; elapsedMs: number }; // the player is here, but their problem's timer ran out: a skip

/**
 * What happens next in an active match, as `me` looks at it at `now`. Steps that change the match are
 * applied one at a time and the match is read again, so the next step sees the result.
 * `playing` is false when the player only passes by, e.g. on the home page: that doesn't start a problem or count as rejoining.
 */
export function nextStep({ m, me }: MatchState, now: number, playing: boolean): Step {
  if (m.status !== "active") return { kind: "none" };
  // the longest gone goes first, so a player who drops after their opponent can't win by it
  const dropped = m.sides
    .filter((s) => s.player_id && s.current < PROBLEMS_PER_MATCH && now - Date.parse(s.last_seen) > REJOIN_MS)
    .sort((a, b) => Date.parse(a.last_seen) - Date.parse(b.last_seen))[0];
  if (dropped) return { kind: "drop", side: dropped };
  if (m.sides.every((s) => progress(m, s, now) >= PROBLEMS_PER_MATCH)) return { kind: "settle" };
  if (me.current >= PROBLEMS_PER_MATCH || !playing) return { kind: "none" };
  if (!me.shown_at) return { kind: "show" };
  const elapsedMs = now - Date.parse(me.shown_at);
  return elapsedMs <= m.problems[me.current].timerMs ? { kind: "seen" } : { kind: "timeout", elapsedMs };
}

/** Quitting or dropping out: a free cancel before your first answer, while you have some left today, else a loss. */
export function leaving(m: MatchData, side: SideRow, cancelledToday: number): "cancel" | "forfeit" {
  const answered = m.answers.some((a) => a.side === side.side);
  return !answered && cancelledToday < FREE_CANCELS_PER_DAY ? "cancel" : "forfeit";
}

/** The stored answer for a choice (null: skip) made `elapsedMs` after the problem appeared. Late counts as a skip. */
export function answerRow(slot: Slot, answerIndex: number, choice: number | null, elapsedMs: number, awayMs: number) {
  const c = elapsedMs > slot.timerMs ? null : choice;
  const correct = c === null ? null : c === answerIndex;
  return {
    choice: c,
    correct,
    elapsed_ms: Math.min(elapsedMs, slot.timerMs),
    points: points(correct, elapsedMs, slot.timerMs),
    away_ms: awayMs,
    flagged: correct === true && awayMs > AWAY_FLAG_MS,
  };
}

type Settled = { side: number; player_id: string | null; score: number; outcome: number; forfeit: boolean } & Rating;

/**
 * The final result: each side's score, outcome and new rating, and the problems' new ratings.
 * `players` are the current ratings of the sides with accounts; `templates` the problems' live ratings.
 */
export function settlement(
  m: MatchData,
  forfeitSide: number | null,
  players: ({ id: string } & Rating)[],
  templates: ({ template_id: string } & Rating)[],
): { sides: Settled[]; templates: ({ template_id: string } & Rating)[] } {
  // a bot, or an account deleted mid-match, plays at its starting rating
  const ratings: Rating[] = m.sides.map(
    (s) => players.find((p) => p.id === s.player_id) ?? { rating: s.rating_before, rd: BOT_RD, vol: START.vol },
  );
  const totals = m.sides.map((s) =>
    sideAnswers(m, s).reduce((t, a) => ({ score: t.score + a.points, timeMs: t.timeMs + a.elapsedMs }), { score: 0, timeMs: 0 }),
  );
  const first = forfeitSide === null ? decide(totals[0], totals[1]) : forfeitSide === 0 ? 0 : 1;
  const vsBot = m.sides.some((s) => s.bot);

  const sides = m.sides.map((s, i) => {
    const result = i === 0 ? first : 1 - first;
    const next = s.player_id ? rateMatch(ratings[i], ratings[1 - i], result, vsBot) : ratings[i];
    return { side: s.side, player_id: s.player_id, score: totals[i].score, outcome: result, forfeit: forfeitSide === i, ...next };
  });

  // every player answer is a game against its problem; a bot's answers don't rate problems
  const problemRatings = new Map<string, Rating>(templates.map((r) => [r.template_id, { rating: r.rating, rd: r.rd, vol: r.vol }]));
  for (const a of m.answers) {
    const slot = m.problems[a.idx];
    const cur = problemRatings.get(slot.templateId) ?? { rating: slot.rating, rd: TEMPLATE_RD, vol: START.vol };
    problemRatings.set(slot.templateId, rateProblem(cur, ratings[a.side], a.correct === true));
  }
  return { sides, templates: [...problemRatings].map(([template_id, r]) => ({ template_id, ...r })) };
}
