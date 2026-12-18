import { buildProblem } from "@/problems";
import { PROBLEMS_PER_MATCH } from "./game";
import type { MatchData, MatchState } from "./match";
import { progress, sideAnswers } from "./rules";
import { seedOf } from "./plan";
import { mathToHtml, texToHtml } from "./tex";

// Everything a player's browser gets about a match passes through here (spec §5: the correct answer
// never reaches the client before the round ends). Pure: the caller supplies the time and the opponent's name.

export type MatchView = {
  status: MatchData["status"];
  current: number;
  total: number;
  opponent: { name: string; rating: number | null; progress: number };
  problem: { idx: number; html: string; options: string[]; timerMs: number; remainingMs: number } | null;
  result: {
    outcome: number;
    youLeft: boolean;
    theyLeft: boolean;
    vsBot: boolean;
    yourScore: number;
    theirScore: number;
    ratingBefore: number;
    ratingAfter: number;
    rows: {
      html: string;
      options: string[];
      answerIndex: number;
      choice: number | null;
      points: number;
      elapsedMs: number;
      theirs: { choice: number | null; correct: boolean | null; points: number } | null; // null: never got to it; choice null when their numbers differed
    }[];
  } | null;
};

/** The opponent's account, if this player may see who it is: not a bot, not anonymous, not deleted. */
export const opponentAccount = ({ them }: MatchState) => (!them.bot && !them.anonymous && them.player_id) || null;

/**
 * What this player may see. Right answers and the opponent's results only appear once the match is done.
 * `username` is the name of `opponentAccount(state)`, looked up by the caller; null shows "Anonymous".
 */
export function matchView(state: MatchState, now: number, username: string | null): MatchView {
  const { m, me, them } = state;
  const done = m.status === "done";
  const known = opponentAccount(state) !== null;

  const view: MatchView = {
    status: m.status,
    current: me.current,
    total: PROBLEMS_PER_MATCH,
    opponent: {
      name: done && them.bot ? "Bot" : ((known && username) || "Anonymous"),
      rating: known ? them.rating_before : null,
      progress: progress(m, them, now),
    },
    problem: null,
    result: null,
  };
  const render = (i: number) => {
    const p = buildProblem(m.problems[i].templateId, seedOf(m.problems[i], me.side));
    return { html: texToHtml(p.tex), options: p.options.map(mathToHtml), answerIndex: p.answerIndex };
  };

  if (m.status === "active" && me.current < PROBLEMS_PER_MATCH && me.shown_at) {
    const { html, options } = render(me.current); // never answerIndex while the match is on
    const { timerMs } = m.problems[me.current];
    const remainingMs = Math.max(0, timerMs - (now - Date.parse(me.shown_at)));
    view.problem = { idx: me.current, html, options, timerMs, remainingMs };
  }
  if (done) {
    const [yours, theirs] = [me, them].map((s) => new Map(sideAnswers(m, s).map((a) => [a.idx, a])));
    view.result = {
      outcome: me.outcome!,
      youLeft: me.forfeit,
      theyLeft: them.forfeit,
      vsBot: !!them.bot,
      yourScore: me.score!,
      theirScore: them.score!,
      ratingBefore: me.rating_before,
      ratingAfter: me.rating_after ?? me.rating_before,
      rows: m.problems.map((slot, i) => {
        const mine = yours.get(i);
        // the opponent's option only means something on the same numbers, as in matches before own seeds
        const sameNumbers = seedOf(slot, me.side) === seedOf(slot, them.side);
        const answer = theirs.get(i);
        return {
          ...render(i),
          choice: mine?.choice ?? null,
          points: mine?.points ?? 0,
          elapsedMs: mine?.elapsedMs ?? 0,
          theirs: answer ? { choice: sameNumbers ? answer.choice : null, correct: answer.correct, points: answer.points } : null,
        };
      }),
    };
  }
  return view;
}
