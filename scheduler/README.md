# Independent GitHub Actions scheduler watchdog

GitHub's native `schedule` events are best-effort. This Worker provides an independent fallback for the profile SVG workflows.

## What it does

Every 15 minutes, Cloudflare Workers Cron Triggers invoke this Worker. For each workflow it:

1. Queries GitHub for the latest run on `main`.
2. Skips dispatch if a run is queued/in progress or was created in the last 13 minutes.
3. Otherwise calls GitHub's `workflow_dispatch` API for that workflow.

It watches:

- `.github/workflows/profile-visuals.yml`
- `.github/workflows/contribution-snake.yml`
- `.github/workflows/repo-observatory.yml`

The native GitHub schedules remain enabled. The Worker is a watchdog, not a second unconditional scheduler, so it normally avoids duplicate runs when GitHub's own scheduler is healthy.

## One-time setup

### 1. Create a narrowly scoped GitHub token

Create a fine-grained personal access token at https://github.com/settings/personal-access-tokens/new.

- Resource owner: `GraveEaterMadison`
- Repository access: only `GraveEaterMadison`
- Repository permissions:
  - **Actions: Read and write**

The token is used only to inspect workflow runs and dispatch the three workflows. Do not put it in this repository or commit it.

### 2. Deploy the Worker

Install Node.js, then from this directory run:

```bash
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

When prompted for `GITHUB_TOKEN`, paste the fine-grained token. Wrangler uploads it as an encrypted Worker secret. The cron expression is already configured in `wrangler.toml`.

### 3. Verify it

Run:

```bash
npx wrangler tail graveeatermadison-actions-watchdog
```

At the next quarter-hour check, logs should show either:

- `SKIP ... latest run is ... minutes old` when GitHub's native schedule worked; or
- `DISPATCHED ...` when the workflow had no recent run.

Then inspect https://github.com/GraveEaterMadison/GraveEaterMadison/actions. Fallback runs appear as `workflow_dispatch`, not `schedule`.

## Timing and reliability

The Worker runs at minutes 14, 29, 44, and 59 UTC. These are just after the current GitHub schedules at minutes 7/10/13, 22/25/28, 37/40/43, and 52/55/58. The 13-minute freshness window avoids dispatching when a native run has already been created.

Cloudflare Cron Triggers are independent of GitHub Actions' cron scheduler, but no hosted scheduler is infallible. Check Worker logs and GitHub Actions history periodically.

## Troubleshooting

- HTTP 401/403: regenerate the fine-grained token and confirm **Actions: Read and write** for this exact repository.
- HTTP 404: verify the repository name and workflow filenames.
- No Worker logs: confirm the Worker is deployed and its Cron Trigger appears under Settings → Triggers.
- The Worker cannot create scheduled GitHub runs without the token; never expose the token in a URL, source file, or log.
