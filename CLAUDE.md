@AGENTS.md

# Theorem

- The design decisions are in `docs/spec.md`. Follow them; ask before changing one.
- Before calling work done: `npm test`, `npx tsc --noEmit`, `npx eslint src`, `npm run build`.
- To see the site without keys: `npm run dev:fake` (local database, prints sign-in cookies for two players).
- `src/problems/pool/` is private and git-ignored. Never commit it, copy it into tracked files, or quote its formulas in commits or PRs.
- Database changes go in a new numbered file in `supabase/`. The owner runs them by hand in the Supabase dashboard.
