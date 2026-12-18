import { buildProblem, templates } from "@/problems";
import {
  outcome as decide,
  pickProblems,
  points,
  PROBLEMS_PER_MATCH,
  rateMatch,
  rateProblem,
  simulateBot,
  START,
  TEMPLATE_RD,
  timerMs,
  matchTopics,
  type Rating,
} from "./game";
import { admin } from "./supabase";

// Server-only: match rules on top of the database. Nothing here checks who is asking; the server actions do.

export type Slot = { templateId: string; seed: number; rating: number; timerMs: number };
export type SideRow = {
  match_id: string;
  side: number;
  player_id: string | null;
  bot: { correct: boolean; elapsedMs: number; choice?: number }[] | null; // choice is missing in the oldest matches
  anonymous: boolean;
  started_at: string;
  active: boolean;
  current: number;
  shown_at: string | null;
  last_seen: string;
  rating_before: number;
  rating_after: number | null;
  score: number | null;
  outcome: number | null;
  forfeit: boolean;
};
export type AnswerRow = { side: number; idx: number; choice: number | null; correct: boolean | null; elapsed_ms: number; points: number };
export type MatchData = {
  id: string;
  status: "active" | "done" | "cancelled";
  problems: Slot[];
  started_at: string;
  sides: SideRow[];
  answers: AnswerRow[];
};

const REJOIN_MS = 30_000;
const FREE_CANCELS_PER_DAY = 3;
const AWAY_FLAG_MS = 15_000;
const BOT_RD = 50;
const QUEUE_BOT_MS = 120_000;
const QUEUE_STALE_MS = 10_000;

const iso = (ms: number) => new Date(ms).toISOString();

/** Supabase returns errors instead of throwing: don't carry on with half the data. */
export function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

export async function activeMatchId(playerId: string): Promise<string | null> {
  const row = must(await admin().from("match_players").select("match_id").eq("player_id", playerId).eq("active", true).maybeSingle());
  return row?.match_id ?? null;
}

export async function loadMatch(id: string): Promise<MatchData | null> {
  const db = admin();
  const [match, sides, answers] = await Promise.all([
    db.from("matches").select("*").eq("id", id).maybeSingle(),
    db.from("match_players").select("*").eq("match_id", id).order("side"),
    db.from("answers").select("*").eq("match_id", id),
  ]);
  const m = must(match);
  return m && { ...m, sides: must(sides), answers: must(answers) };
}

// ---------- queue ----------

async function recentTemplates(playerId: string) {
  const db = admin();
  const last = must(await db.from("match_players").select("match_id").eq("player_id", playerId).order("started_at", { ascending: false }).limit(3));
  if (!last?.length) return [];
  const rows = must(await db.from("matches").select("problems").in("id", last.map((r) => r.match_id)));
  return (rows ?? []).flatMap((m) => (m.problems as Slot[]).map((p) => p.templateId));
}

async function createMatch(me: { id: string; rating: number }, opponent: { id: string; rating: number } | null): Promise<string | null> {
  const db = admin();
  const other = opponent?.rating ?? me.rating - Math.random() * 100; // the bot is at or a bit below your level
  const [live, ...recent] = await Promise.all([
    db.from("template_ratings").select("template_id, rating"),
    recentTemplates(me.id),
    opponent ? recentTemplates(opponent.id) : [],
  ]);
  const liveRating = new Map((must(live) ?? []).map((r) => [r.template_id, r.rating as number]));
  const pool = templates.map((t) => ({ id: t.id, topic: t.topic, rating: liveRating.get(t.id) ?? t.rating }));
  const topics = matchTopics(me.rating, opponent?.rating ?? null);

  const problems: Slot[] = pickProblems(pool, (me.rating + other) / 2, topics, new Set(recent.flat()), Math.random).map((p) => {
    for (;;) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      try {
        buildProblem(p.id, seed); // rare seeds give duplicate fraction options: draw again
        return { templateId: p.id, seed, rating: p.rating, timerMs: timerMs(p.rating) };
      } catch {}
    }
  });

  const bot = simulateBot(other, problems, Math.random).map((b, i) => {
    const { answerIndex } = buildProblem(problems[i].templateId, problems[i].seed);
    return { ...b, choice: b.correct ? answerIndex : (answerIndex + 1 + Math.floor(Math.random() * 5)) % 6 };
  });

  return must(
    await db.rpc("start_match", {
      p_me: me.id,
      p_opponent: opponent?.id ?? null,
      p_problems: problems,
      p_bot_rating: opponent ? null : other,
      p_bot: opponent ? null : bot,
    }),
  );
}

/** One queue heartbeat: pairs the player if someone suitable is waiting, or with a bot after 2 minutes. */
export async function tickQueue(playerId: string): Promise<{ matchId: string } | { waitedMs: number } | null> {
  const db = admin();
  const now = Date.now();
  // only a fresh entry counts: someone who closed the queue page and comes back later hasn't been waiting
  const me = must(
    await db.from("queue").update({ seen_at: iso(now) }).eq("player_id", playerId).gte("seen_at", iso(now - QUEUE_STALE_MS)).select("*").maybeSingle(),
  );
  if (!me) {
    // checked after the queue row, not before: the opponent's start_match may have just taken it
    const matchId = await activeMatchId(playerId);
    if (matchId) return { matchId };
    must(await db.from("queue").delete().eq("player_id", playerId));
    return null;
  }

  const waitedMs = Math.max(0, now - Date.parse(me.joined_at));
  const reach = 100 + 200 * Math.min(1, waitedMs / QUEUE_BOT_MS); // ±100 widening to ±300
  const waiting = must(
    await db
      .from("queue")
      .select("player_id, rating")
      .neq("player_id", playerId)
      .gte("seen_at", iso(now - QUEUE_STALE_MS))
      .gte("rating", me.rating - reach)
      .lte("rating", me.rating + reach),
  );
  const nearest = (waiting ?? []).sort((a, b) => Math.abs(a.rating - me.rating) - Math.abs(b.rating - me.rating))[0];
  if (nearest || waitedMs >= QUEUE_BOT_MS) {
    const id = await createMatch({ id: playerId, rating: me.rating }, nearest ? { id: nearest.player_id, rating: nearest.rating } : null);
    if (id) return { matchId: id };
  }
  return { waitedMs };
}

// ---------- playing ----------

const botTotalMs = (s: SideRow) => s.bot!.reduce((t, b) => t + b.elapsedMs, 0);

/** How many problems this side has finished by now. */
export function progress(m: MatchData, s: SideRow): number {
  if (!s.bot) return s.player_id ? s.current : PROBLEMS_PER_MATCH; // a deleted account can't hold up the other player
  let left = Date.now() - Date.parse(m.started_at);
  let n = 0;
  while (n < s.bot.length && (left -= s.bot[n].elapsedMs) >= 0) n++;
  return n;
}

/** Store one answer and move on. Double submits are harmless: only the first insert counts. */
export async function record(m: MatchData, side: SideRow, choice: number | null, elapsedMs: number, awayMs: number) {
  const idx = side.current;
  const slot = m.problems[idx];
  const c = elapsedMs > slot.timerMs ? null : choice;
  const correct = c === null ? null : c === buildProblem(slot.templateId, slot.seed).answerIndex;
  const db = admin();
  const { error } = await db.from("answers").insert({
    match_id: m.id,
    side: side.side,
    idx,
    choice: c,
    correct,
    elapsed_ms: Math.min(elapsedMs, slot.timerMs),
    points: points(correct, elapsedMs, slot.timerMs),
    away_ms: awayMs,
    flagged: correct === true && awayMs > AWAY_FLAG_MS,
  });
  if (error && error.code !== "23505") throw new Error(error.message); // 23505: already recorded, just move on
  must(
    await db
      .from("match_players")
      .update({ current: idx + 1, shown_at: null })
      .eq("match_id", m.id)
      .eq("side", side.side)
      .eq("current", idx),
  );
}

async function settle(m: MatchData, forfeitSide: number | null) {
  const db = admin();
  const ids = m.sides.flatMap((s) => s.player_id ?? []);
  const [profiles, live] = await Promise.all([
    db.from("profiles").select("id, rating, rd, vol").in("id", ids),
    db.from("template_ratings").select("*").in("template_id", m.problems.map((p) => p.templateId)),
  ]);
  const rows = must(profiles) ?? [];
  // each player has one active match at a time, so these ratings can't change under us
  const ratings: Rating[] = m.sides.map(
    (s) => rows.find((p) => p.id === s.player_id) ?? { rating: s.rating_before, rd: BOT_RD, vol: START.vol },
  );
  const totals = m.sides.map((s) =>
    s.bot
      ? { score: s.bot.reduce((t, b, i) => t + points(b.correct, b.elapsedMs, m.problems[i].timerMs), 0), timeMs: botTotalMs(s) }
      : m.answers
          .filter((a) => a.side === s.side)
          .reduce((t, a) => ({ score: t.score + a.points, timeMs: t.timeMs + a.elapsed_ms }), { score: 0, timeMs: 0 }),
  );
  const first = forfeitSide === null ? decide(totals[0], totals[1]) : forfeitSide === 0 ? 0 : 1;
  const vsBot = m.sides.some((s) => s.bot);

  const sides = m.sides.map((s, i) => {
    const result = i === 0 ? first : 1 - first;
    const next = s.player_id ? rateMatch(ratings[i], ratings[1 - i], result, vsBot) : ratings[i];
    return { side: s.side, player_id: s.player_id, score: totals[i].score, outcome: result, forfeit: forfeitSide === i, ...next };
  });

  const problemRatings = new Map<string, Rating>((must(live) ?? []).map((r) => [r.template_id, { rating: r.rating, rd: r.rd, vol: r.vol }]));
  for (const a of m.answers) {
    const slot = m.problems[a.idx];
    const cur = problemRatings.get(slot.templateId) ?? { rating: slot.rating, rd: TEMPLATE_RD, vol: START.vol };
    problemRatings.set(slot.templateId, rateProblem(cur, ratings[a.side], a.correct === true));
  }
  must(
    await db.rpc("settle_match", {
      p_match: m.id,
      p_sides: sides,
      p_templates: [...problemRatings].map(([template_id, r]) => ({ template_id, ...r })),
    }),
  );
}

/** A player quits or drops out: free cancel before their first answer (3 a day), otherwise a loss. */
export async function leave(m: MatchData, side: SideRow) {
  const db = admin();
  if (!m.answers.some((a) => a.side === side.side)) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const { count, error } = await db
      .from("matches")
      .select("*", { count: "exact", head: true })
      .eq("cancelled_by", side.player_id)
      .gte("started_at", today.toISOString());
    if (error) throw new Error(error.message);
    if ((count ?? 0) < FREE_CANCELS_PER_DAY) {
      must(await db.rpc("cancel_match", { p_match: m.id, p_by: side.player_id }));
      return;
    }
  }
  await settle(m, side.side);
}

/**
 * Bring a match up to date: there is no background job, so whoever looks at it next applies the rules
 * (drop-outs, timed-out problems, the final result). Null if the player isn't in this match.
 * `playing` is false when the player only passes by, e.g. on the home page: that doesn't start a problem or count as rejoining.
 */
export async function advance(id: string, playerId: string, playing = true): Promise<{ m: MatchData; me: SideRow; them: SideRow } | null> {
  for (let guard = 0; ; guard++) {
    const m = await loadMatch(id);
    const me = m?.sides.find((s) => s.player_id === playerId);
    if (!m || !me) return null;
    const them = m.sides[1 - me.side];
    const done = { m, me, them };
    if (m.status !== "active" || guard > 5) return done;

    const now = Date.now();
    const unfinished = m.sides.filter((s) => s.player_id && s.current < PROBLEMS_PER_MATCH);
    const dropped = unfinished
      .filter((s) => now - Date.parse(s.last_seen) > REJOIN_MS)
      .sort((a, b) => Date.parse(a.last_seen) - Date.parse(b.last_seen))[0];
    if (dropped) {
      await leave(m, dropped);
      continue;
    }
    if (m.sides.every((s) => progress(m, s) >= PROBLEMS_PER_MATCH)) {
      await settle(m, null);
      continue;
    }
    if (me.current >= PROBLEMS_PER_MATCH || !playing) return done;

    const mine = () => admin().from("match_players").update({ last_seen: iso(now), ...(me.shown_at ? {} : { shown_at: iso(now) }) }).eq("match_id", id).eq("side", me.side);
    if (!me.shown_at) {
      must(await mine().eq("current", me.current).is("shown_at", null));
      continue;
    }
    must(await mine());
    const elapsed = now - Date.parse(me.shown_at);
    if (elapsed <= m.problems[me.current].timerMs) return done;
    await record(m, me, null, elapsed, 0);
  }
}
