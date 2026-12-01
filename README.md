# נקודה טובה — Point Of Good

A minimalist Hebrew-language daily mindfulness app. Once a day, you get one
short thought — a nudge to pause, notice something, or reconnect with someone.

No account. No login. No tracking.

---

## What it does

- Users open the web app and opt in to daily push notifications with a single
  toggle.
- Every day, all opted-in users receive one message from a curated list.
- Opting out deletes the push subscription from the server. The anonymous
  identifier remains so preferences are remembered if the user returns.

## Stack

| Layer     | Technology                                                                 |
| --------- | -------------------------------------------------------------------------- |
| Runtime   | [Deno](https://deno.land/)                                                 |
| Server    | Deno HTTP (`Deno.serve`) — no framework                                    |
| Database  | [Supabase](https://supabase.com/) (Postgres)                               |
| Push      | Web Push API + VAPID ([`@negrel/webpush`](https://jsr.io/@negrel/webpush)) |
| Hosting   | GCP Cloud Run (free tier)                                                  |
| Scheduler | GCP Cloud Scheduler (triggers daily push)                                  |
| Frontend  | Vanilla HTML/JS/CSS — no build step                                        |

## Project structure

```
src/
  main.ts        — HTTP server, all routes, DB access, push dispatch
  index.html     — single-page UI (Hebrew, RTL)
  index.js       — client-side subscription logic
  sw.js          — service worker (push event handler)
  style.css      — dark-ocean theme, design tokens
  config.ts      — push notification config (title, TTL)
  messeges.ts    — daily message strings
  types.t.ts     — TypeScript types
specs/
  SPEC.md        — full application spec, known bugs, security notes
Dockerfile
deno.json
```

## Local development

**Prerequisites:** [Deno](https://deno.land/) installed.

1. Copy `.env.example` to `.env` and fill in your credentials (see §Environment
   variables below).
2. Run the dev server:

```sh
deno task dev
```

The server starts on `http://localhost:8000` with file watching enabled.

> Push notifications require HTTPS and a valid VAPID keypair. For local testing,
> use a tunneling tool like [ngrok](https://ngrok.com/) to expose `localhost`
> over HTTPS.

## Environment variables

Create a `.env` file at the project root (never commit it):

```env
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_KEY=<service-role-key>
VAPID_KEYS=<json-object-with-public-and-private-keys>
VAPID_SUBJECT=mailto:<your@email.com>
PUSH_TRIGGER_SECRET=<random-high-entropy-string>
```

To generate a fresh VAPID keypair:

```sh
deno eval "import * as wp from 'jsr:@negrel/webpush'; const k = await wp.generateVapidKeys(); console.log(JSON.stringify(await wp.exportVapidKeys(k)));"
```

## Deployment (GCP Cloud Run)

1. Build and push the container image:

```sh
gcloud builds submit --tag gcr.io/<project-id>/point
```

2. Deploy to Cloud Run:

```sh
gcloud run deploy point \
  --image gcr.io/<project-id>/point \
  --platform managed \
  --region <region> \
  --allow-unauthenticated \
  --set-env-vars "SUPABASE_URL=...,SUPABASE_KEY=...,VAPID_KEYS=...,VAPID_SUBJECT=...,PUSH_TRIGGER_SECRET=..."
```

Prefer Cloud Run's Secret Manager integration over inline `--set-env-vars` for
production.

3. Set up Cloud Scheduler to call `POST /send` once a day:

```sh
gcloud scheduler jobs create http daily-push \
  --schedule "0 8 * * *" \
  --uri "https://<cloud-run-url>/send" \
  --message-body "" \
  --headers "x-push-secret=<PUSH_TRIGGER_SECRET>,Content-Type=application/json" \
  --http-method POST \
  --time-zone "Asia/Jerusalem"
```

## Supabase schema

```sql
create table subscription (
  id               text primary key,
  push_subscription text,
  enabled          boolean not null default false
);

create index on subscription (enabled);
```

## Known issues and design notes

See [`specs/SPEC.md`](specs/SPEC.md) for the full specification including
security risks, bugs, performance notes, and open design questions.
