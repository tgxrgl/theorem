import { must, type SideRow } from "./match";
import { admin } from "./supabase";

export type Game = {
  id: string;
  date: string;
  opponent: string;
  opponentAccount: boolean; // has a public profile to link to
  outcome: number;
  score: number;
  theirScore: number;
  ratingBefore: number;
  ratingAfter: number;
};

const SHOWN = 100;

/** A player's latest finished matches, newest first. */
export async function history(playerId: string, isOwner: boolean): Promise<Game[]> {
  const db = admin();
  let query = db.from("match_players").select("*").eq("player_id", playerId).not("outcome", "is", null);
  // a match someone else sees as "vs Anonymous" must not show up here under this player's name
  if (!isOwner) query = query.eq("anonymous", false);
  const mine = (must(await query.order("started_at", { ascending: false }).limit(SHOWN)) ?? []) as SideRow[];
  if (!mine.length) return [];

  const theirs = must(await db.from("match_players").select("*").in("match_id", mine.map((r) => r.match_id))) as SideRow[];
  const other = new Map(theirs.filter((r) => r.player_id !== playerId).map((r) => [r.match_id, r]));
  const ids = [...other.values()].flatMap((r) => (r.anonymous ? [] : (r.player_id ?? [])));
  const names = ids.length ? must(await db.from("profiles").select("id, username").in("id", ids)) : [];
  const nameOf = new Map((names ?? []).map((p) => [p.id, p.username as string]));

  return mine.map((r) => {
    const them = other.get(r.match_id);
    const username = them?.player_id && !them.anonymous ? nameOf.get(them.player_id) : undefined;
    return {
      id: r.match_id,
      date: r.started_at,
      opponent: them?.bot ? "Bot" : (username ?? "Anonymous"),
      opponentAccount: !!username,
      outcome: r.outcome!,
      score: r.score ?? 0,
      theirScore: them?.score ?? 0,
      ratingBefore: r.rating_before,
      ratingAfter: r.rating_after ?? r.rating_before,
    };
  });
}
