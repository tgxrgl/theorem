import { buildProblem, templates } from "@/problems";
import { planMatch, seedOf, type Slot } from "./plan";
import { answerRow, leaving, nextStep, settlement } from "./rules";
import { admin } from "./supabase";

// Server-only: match rules on top of the database. Nothing here checks who is asking; the server actions do.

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

/** A match seen from one player's side. */
export type MatchState = { m: MatchData; me: SideRow; them: SideRow };

/** How long the queue looks for a player before giving a bot; the search widens to ±300 over the same time.
 * Spec §3 says 2 minutes: 1 minute is temporary, for testing. */
export const QUEUE_BOT_MS = 60_000;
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
  const [live, ...recent] = await Promise.all([
    db.from("template_ratings").select("template_id, rating"),
    recentTemplates(me.id),
    opponent ? recentTemplates(opponent.id) : [],
  ]);
  const liveRating = new Map((must(live) ?? []).map((r) => [r.template_id, r.rating as number]));
  const pool = templates.map((t) => ({ id: t.id, topic: t.topic, rating: liveRating.get(t.id) ?? t.rating }));
  const { problems, bot } = planMatch(me, opponent, pool, new Set(recent.flat()), Math.random);

  return must(
    await db.rpc("start_match", {
      p_me: me.id,
      p_opponent: opponent?.id ?? null,
      p_problems: problems,
      p_bot_rating: bot?.rating ?? null,
      p_bot: bot?.answers ?? null,
    }),
  );
}

/** One queue heartbeat: pairs the player if someone suitable is waiting, or with a bot after QUEUE_BOT_MS. */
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

/** Store one answer and move on. Double submits are harmless: only the first insert counts. */
export async function record(m: MatchData, side: SideRow, choice: number | null, elapsedMs: number, awayMs: number) {
  const idx = side.current;
  const slot = m.problems[idx];
  const row = answerRow(slot, buildProblem(slot.templateId, seedOf(slot, side.side)).answerIndex, choice, elapsedMs, awayMs);
  const db = admin();
  const { error } = await db.from("answers").insert({ match_id: m.id, side: side.side, idx, ...row });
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
  const [players, live] = await Promise.all([
    db.from("profiles").select("id, rating, rd, vol").in("id", m.sides.flatMap((s) => s.player_id ?? [])),
    db.from("template_ratings").select("*").in("template_id", m.problems.map((p) => p.templateId)),
  ]);
  // each player has one active match at a time, so these ratings can't change under us
  const result = settlement(m, forfeitSide, must(players) ?? [], must(live) ?? []);
  must(await db.rpc("settle_match", { p_match: m.id, p_sides: result.sides, p_templates: result.templates }));
}

/** A player quits or drops out: free cancel before their first answer (3 a day), otherwise a loss. */
export async function leave(m: MatchData, side: SideRow) {
  const db = admin();
  let cancelledToday = 0;
  if (!m.answers.some((a) => a.side === side.side)) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const { count, error } = await db
      .from("matches")
      .select("*", { count: "exact", head: true })
      .eq("cancelled_by", side.player_id)
      .gte("started_at", today.toISOString());
    if (error) throw new Error(error.message);
    cancelledToday = count ?? 0;
  }
  if (leaving(m, side, cancelledToday) === "cancel") must(await db.rpc("cancel_match", { p_match: m.id, p_by: side.player_id }));
  else await settle(m, side.side);
}

/**
 * Bring a match up to date: there is no background job, so whoever looks at it next applies the rules
 * (see nextStep). Null if the player isn't in this match.
 */
export async function advance(id: string, playerId: string, playing = true): Promise<MatchState | null> {
  for (let guard = 0; ; guard++) {
    const m = await loadMatch(id);
    const me = m?.sides.find((s) => s.player_id === playerId);
    if (!m || !me) return null;
    const state = { m, me, them: m.sides[1 - me.side] };
    if (guard > 5) return state;

    const now = Date.now();
    const step = nextStep(state, now, playing);
    const mine = () => admin().from("match_players").update({ last_seen: iso(now) }).eq("match_id", id).eq("side", me.side);
    switch (step.kind) {
      case "none":
        return state;
      case "drop":
        await leave(m, step.side);
        break;
      case "settle":
        await settle(m, null);
        break;
      case "show":
        must(await admin().from("match_players").update({ last_seen: iso(now), shown_at: iso(now) }).eq("match_id", id).eq("side", me.side).eq("current", me.current).is("shown_at", null));
        break;
      case "seen":
        must(await mine());
        return state;
      case "timeout":
        must(await mine());
        await record(m, me, null, step.elapsedMs, 0);
        break;
    }
  }
}
