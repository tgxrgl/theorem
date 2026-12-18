import type { ReactNode } from "react";

const STOPS = ["A", "B", "C", "D", "E"];

/**
 * One player's lane through a match: five stops, A (easiest) to E (hardest).
 * `progress` is how many problems they have finished, so stop `progress` is the one they're on.
 */
export function Lane({
  label,
  progress,
  total = STOPS.length,
  you = false,
  bar,
  children,
}: {
  label: ReactNode;
  progress: number;
  total?: number;
  you?: boolean;
  /** Props for an accessible progressbar on the stops, when the lane carries real match data. */
  bar?: { label: string };
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className={`w-24 shrink-0 truncate text-sm sm:w-32 ${you ? "font-extrabold text-ink" : "font-semibold text-muted"}`}>
        {label}
      </span>
      <div
        className="flex flex-1 items-center"
        {...(bar
          ? { role: "progressbar", "aria-label": bar.label, "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": progress }
          : { "aria-hidden": true })}
      >
        {STOPS.slice(0, total).map((s, i) => {
          const done = i < progress;
          const here = i === progress;
          return (
            <div key={s} className="flex flex-1 items-center last:flex-none">
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold transition-colors duration-500 sm:size-8 sm:text-sm ${
                  done
                    ? "bg-leaf text-white"
                    : here
                      ? `border-2 border-leaf bg-sage/30 text-leaf-dark ${you ? "ring-4 ring-leaf/15" : ""}`
                      : "border-2 border-sage/60 text-muted"
                }`}
              >
                {s}
              </span>
              {i < total - 1 && (
                <span className={`mx-1 h-0.5 flex-1 rounded-full transition-colors duration-500 ${done ? "bg-leaf" : "bg-sage/50"}`} />
              )}
            </div>
          );
        })}
      </div>
      {/* both lanes keep this slot, so the stops of the two lanes always line up */}
      <span className="hidden w-16 shrink-0 text-right text-sm text-muted sm:block">{children}</span>
    </div>
  );
}
