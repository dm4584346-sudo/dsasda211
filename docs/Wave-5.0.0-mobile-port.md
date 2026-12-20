# Wave 5.0 mobile compatibility
Implemented in Android and iOS

- Optional Supabase sync for personal 2027 listening totals with idempotent device batches, account checks, pagination and per-device erase.
- SQL migration for year totals and music reviews. It is intentionally not applied automatically.
- Cross-device queue handoff is available in iOS using the same authenticated native path as Android.
- Room proposal controls on iOS now include vote, unvote and request limits, matching Android.
- Existing local history remains the source of truth when cloud sync is disabled or unavailable.
- Existing themes, playback, downloads, lyrics, profile data and navigation are preserved.

Requires owner action

Run `docs/Wave-5.0.0-Supabase.sql` in the Supabase SQL editor for cloud totals and reviews. The app does not contain a service key and does not change existing tables.

Not included because mobile or server support is absent or would require unsafe assumptions: Discord RPC, Spotify source, desktop-only window controls, direct VK audio downloading, and server-side year statistics before this migration is installed.
