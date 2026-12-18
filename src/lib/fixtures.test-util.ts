// A match in memory for the pure match tests: five sample problems, two sides, answers by choice.
import { buildProblem } from "@/problems";
import { timerMs } from "./game";
import type { AnswerRow, MatchData, MatchState, SideRow } from "./match";

export const T0 = Date.parse("2026-12-18T12:00:00Z");
export const iso = (ms: number) => new Date(ms).toISOString();
const ids = ["alg.linear-one-side", "alg.slope", "alg.arithmetic-sequence", "alg.slope", "alg.linear-one-side"];
export const problems = ids.map((templateId, i) => ({ templateId, seed: 100 + i, rating: 800 + 100 * i, timerMs: timerMs(800 + 100 * i) }));

export const side = (n: number, over: Partial<SideRow> = {}): SideRow => ({
  match_id: "m", side: n, player_id: `p${n}`, bot: null, anonymous: false, started_at: iso(T0), active: true, current: 0,
  shown_at: null, last_seen: iso(T0), rating_before: 1200 + n, rating_after: null, score: null, outcome: null, forfeit: false, ...over,
});
export const answer = (s: number, idx: number, choice: number | null): AnswerRow => {
  const correct = choice === null ? null : choice === buildProblem(problems[idx].templateId, problems[idx].seed).answerIndex;
  return { side: s, idx, choice, correct, elapsed_ms: 5000, points: correct ? 9 : correct === false ? -1.8 : 0 };
};
export const state = (status: MatchData["status"], me: Partial<SideRow>, them: Partial<SideRow>, answers: AnswerRow[] = []): MatchState => {
  const m: MatchData = { id: "m", status, problems, started_at: iso(T0), sides: [side(0, me), side(1, them)], answers };
  return { m, me: m.sides[0], them: m.sides[1] };
};
export const bot = problems.map((p, i) => ({ correct: i % 2 === 0, elapsedMs: 20_000, choice: i % 2 === 0 ? buildProblem(p.templateId, p.seed).answerIndex : 0 }));

