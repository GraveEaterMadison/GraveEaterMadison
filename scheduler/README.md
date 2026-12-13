# Profile refresh scheduler

The repository has one native GitHub Actions workflow for all generated profile assets.

## Refresh workflow

`.github/workflows/refresh.yml` runs at minutes **7, 22, 37, and 52 UTC** (every 15 minutes) and can also be started manually.

The workflow runs three jobs in order:

1. **Cards** renders the profile SVGs and commits only when files change.
2. **Snake** generates the two contribution-snake SVGs and publishes them to the existing `output` branch.
3. **Health** runs even if cards or snake fail. It parses every SVG under `assets/` and `game/`, checks both published snake files and the GitHub Pages endpoints, then updates `assets/observatory/health.svg`.

The workflow uses one concurrency group. Main-branch commits are rebased onto the latest `main` and retried before pushing, so generated updates do not overwrite unrelated commits. The snake output branch and generated file paths remain unchanged.

## Independent fallback

GitHub scheduled events are best-effort. The optional Cloudflare Worker checks the latest run of `refresh.yml` every 15 minutes at minutes 14, 29, 44, and 59 UTC. If no run is active or recent, it dispatches the refresh workflow. This is a fallback, not a replacement for GitHub's native schedule.

The Worker is **not considered deployed until its Cloudflare deployment and Cron Trigger are verified**.

### One-time deployment

1. Create a fine-grained GitHub token for this repository only, with **Actions: Read and write**. Do not put it in the repository or share it in chat.
2. From `scheduler/cloudflare-worker/`, authenticate to Cloudflare and store the token as an encrypted Worker secret.
3. Deploy and verify the Cron Trigger:

```bash
npx wrangler login
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
npx wrangler tail graveeatermadison-actions-watchdog
```

The Worker configuration contains the repository owner, repository name, default branch, and 15-minute Cron Trigger. The token is used to inspect workflow runs and call `workflow_dispatch`.

### Expected behavior

- `SKIP refresh.yml`: a run is active or was created within the 13-minute freshness window.
- `DISPATCHED refresh.yml`: no active or recent run was found, so the Worker requested a fallback run.
- HTTP 401/403: check token expiry and Actions read/write permission.
- HTTP 404: check the repository and workflow filename.
- No logs: check the Worker's deployment and Cron Trigger in Cloudflare.

Fallback runs appear as `workflow_dispatch`, not `schedule`. Neither scheduler guarantees an exact start time; inspect GitHub Actions and Worker logs when diagnosing missed refreshes.
