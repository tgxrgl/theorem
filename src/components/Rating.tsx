import { PROVISIONAL_GAMES } from "@/lib/game";

export const Rating = ({ rating, games }: { rating: number; games: number }) => (
  <>
    {Math.round(rating)}
    {games < PROVISIONAL_GAMES && (
      <span title="Provisional: still settling" className="ml-1 align-top text-[0.6em] font-bold text-muted">
        ?
      </span>
    )}
  </>
);
