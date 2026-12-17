# Accounts, sign-in and cloud data

Status: plan. The sign-in pages exist (`site/sign-in/`, `site/sign-up/`) with placeholder calls in `site/js/auth.js`. Nothing below is built yet.

## Decided (2026-12-17)

- **An account is required to use the app at all.** After installing, the app shows a sign-in screen. People already on v0.1.0 sign in once after updating, and the games on their Mac are uploaded.
- **Apple Developer Program now.** It enables Sign in with Apple and lets us notarize the Mac app. Notarizing ends the "can't be checked" warning, and the stable signature stops macOS from dropping the screen recording permission on every update.
- **Free accounts sync everything.** Paid is about Ask (unlimited) and later features, not storage.
- **Privacy Policy and Terms:** drafts at `site/privacy/` and `site/terms/`, waiting for review. Placeholders are marked.

## What we're building

- A Rooky account, made with Google, Apple, or an email address and a 6-digit code. No passwords.
- The Mac app (and later Windows, web and phone) signs in to that account.
- Your games, reviews, Ask conversations, settings and linked chess.com and Lichess names are stored in the cloud under the account, so they show up on any device.
- Two tiers. Free: 20 Ask questions a day. Paid: unlimited Ask, more features later.

## The parts

```
rookychess.com/sign-in, /sign-up, /account    static pages on Vercel
        │  session cookie on .rookychess.com
api.rookychess.com  ── rooky-api Worker (Cloudflare)
        │     Better Auth: email codes, Google, Apple, OAuth 2.1 for the apps, signing keys
        │     /v1/sync, /v1/account, /v1/billing, Stripe webhooks
        ├── Postgres (Neon, reached through Hyperdrive): users, sessions, subscriptions, games, chats, settings
        └── Resend: sends the 6-digit codes
rooky-ai Worker  ── checks the account's token itself, one quota counter per account (Durable Object)
Rooky.app  ── signs in through the browser, keeps tokens in the Keychain, local SQLite stays the working copy
```

### Sign-in

Better Auth runs inside the `rooky-api` Worker. Plugins:

- **Email code** (`emailOTP`): a 6-digit code that expires after 10 minutes and allows 5 tries. At most 3 sends per address per hour, and a per-IP limit. A code for a new address creates the account, so sign-in and sign-up run the same flow.
- **Google and Apple** (social providers). Apple needs an Apple Developer account.
- **OAuth 2.1 provider**: makes the apps proper OAuth clients, using the authorization code flow with PKCE.
- **JWT**: publishes the public signing keys, so the AI Worker and any future service can check a token without calling the API.

How the Mac app signs in:

1. Sign in opens `rookychess.com/sign-in?from=app` in the normal browser, with a PKCE challenge.
2. The person signs in on the page.
3. The browser opens `rooky://auth/callback?code=…`. The app registers the `rooky://` link type through electron-builder. Dev builds use a `127.0.0.1` callback instead.
4. The app swaps the code for an access token (15 minutes) and a refresh token. The refresh token changes on every use, and the app stores it with `safeStorage` (the Keychain).
5. Signing out, or revoking the session from /account, ends that device's refresh token.

The web uses an HttpOnly session cookie scoped to `.rookychess.com`. Phones later use the same PKCE flow as the desktop app.

### Database: Postgres

Users and billing need a relational database, and so do synced games once there are millions of rows across users. Postgres handles that with an index on `user_id`. Neon gives a branch per pull request, autoscaling and point-in-time restore. Cloudflare Hyperdrive pools the connections from the Workers.

We considered two alternatives:

- **D1**: simpler, but capped at 10 GB per database, which synced games would outgrow.
- **One Durable Object per user, each with its own SQLite**: scales very well and mirrors the app's schema. But queries across users (support, stats, a leaderboard someday) get hard, and it ties the data to Cloudflare.

Tables (Better Auth owns the first four):

| Table | Holds |
|---|---|
| `user`, `session`, `account`, `verification` | Better Auth: people, sessions, Google/Apple links, pending codes |
| `oauth_client`, `oauth_refresh_token` | the apps as OAuth clients, refresh tokens |
| `subscription` | Stripe customer, plan, status, period end |
| `game` | one row per game: id (UUID made on the device), PGN, players, ratings, result, time control, opening, accuracy, source, external id, `updated_at`, `deleted_at`, `seq` |
| `game_review` | the compact review: per move, the grade, eval, best move, motifs and the one-line reason, as JSONB |
| `chat` | Ask conversations per game and move |
| `user_doc` | settings, modes, linked chess.com and Lichess names: one JSON document per kind |

### What goes to the cloud, and what stays on the Mac

Measured on the dev machine: a fully reviewed move takes about 1.4 KB in SQLite, so a 40-move game is about 115 KB. Most of that is the engine lines.

- **Synced:** the game, its compact review (about 5 KB per game), Ask conversations, settings, modes, linked accounts.
- **Kept on the device:** the full engine lines and refutations. Another device recomputes them with Stockfish when the game is opened. That's a few seconds, and the web can use Stockfish compiled to WebAssembly.

At 100,000 users with 500 games each, the compact form is about 250 GB. The full form would be about 6 TB.

### Sync

Local-first. The app keeps working offline and grades live from SQLite. The cloud holds the account's copy that every device syncs with.

- Every synced row gets a UUID made on the device, plus `updated_at` and `deleted_at`. A delete leaves a marker so it reaches the other devices.
- The server stamps each change with a per-user sequence number.
- **Push:** `POST /v1/sync/push` with the rows changed since the last push.
- **Pull:** `GET /v1/sync/pull?since=<seq>` returns the rows other devices changed.
- **Conflicts:** the newer `updated_at` wins, per row. Games barely change after they end, so real conflicts are rare. Settings merge by key.
- **When it runs:** after a game ends, when the app opens, every few minutes while it's open, and on demand in Settings.
- **First sign-in:** the games already on the Mac are uploaded in the background. If the account already has games from another device, both sets are kept, and the move-string dedupe the app already uses (`move_key`) merges copies of the same game.

### Tiers

- The AI Worker reads the plan from the account's quota object. A Stripe webhook updates that object, so an upgrade applies right away.
- Free: 20 questions a day.
- Paid: unlimited, with a hidden fair-use ceiling that protects the daily spend cap.
- Stripe Checkout and the customer portal open in the browser from the app and from /account.

### Account page and your data

`rookychess.com/account`:
- Name, email and connected sign-in methods.
- Plan and billing.
- Devices you're signed in on, with sign out.
- Download your data as JSON plus PGN.
- Delete your account, which removes the cloud data within 30 days.

The App Store requires in-app account deletion for any app that lets you create an account, which matters once there's a phone app. GDPR requires the export.

## Order of work

1. **`rooky-api` Worker** at `api.rookychess.com`: Neon and Hyperdrive, Better Auth with email codes (Resend) and Google, sessions, signing keys. The sign-in pages call it for real.
2. **App sign-in:**
   - a sign-in screen on first launch, which the app can't get past without an account;
   - the `rooky://` link type, PKCE, tokens in the Keychain;
   - an account section in Settings;
   - the AI Worker accepts account tokens, with the 20-a-day quota per account.
3. **Sync v1:** games with compact reviews, chats, settings, modes, linked accounts. Upload what's already on the Mac.
4. **Apple:** Sign in with Apple, plus Developer ID signing and notarization in the release workflow.
5. **Billing:** Stripe, the paid plan, the account page's billing section.
6. **Later:** a web view of your games at rookychess.com, then phones, on the same API.

## Before phase 1

- A Neon project (free plan to start) and a Hyperdrive config in Cloudflare.
- A Resend account, with SPF and DKIM records for rookychess.com in Cloudflare DNS.
- A Google Cloud OAuth client. Its consent screen needs a privacy policy URL and terms URL.
- The Privacy Policy and Terms drafts reviewed and filled in: operator name, contact email, governing law, refund policy.
- Apple Developer Program enrollment. Approval can take a few days, so it can start now.
