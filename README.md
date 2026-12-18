# Theorem

Ranked 1v1 math races: five problems, same for both players, faster right answers score more. See [docs/spec.md](docs/spec.md).

## Run it

1. Create a free [Supabase](https://supabase.com) project. In its SQL editor, run [supabase/schema.sql](supabase/schema.sql), then [supabase/002_pvp.sql](supabase/002_pvp.sql).
2. In Authentication -> URL Configuration, set the site URL to `http://localhost:3000` and add `http://localhost:3000/**` to the redirect URLs. For Google sign-in, switch on the Google provider; the button then appears by itself.
3. Copy `.env.example` to `.env.local` and fill in the project URL and keys.
4. `npm install`, then `npm run dev`, and open http://localhost:3000.

No Supabase account? `npm run dev:fake` runs the site on a local in-memory database.

`npm test` checks every problem template over thousands of seeds, scoring and ratings, and full two-player matches on a real Postgres engine.

The ranked problem pool is private. A public copy runs on three sample templates: see [docs/problems.md](docs/problems.md).

## License

[MIT](LICENSE)
