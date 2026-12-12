const WORKFLOWS = [
  "profile-visuals.yml",
  "contribution-snake.yml",
  "repo-observatory.yml",
];

const API = "https://api.github.com";
const FRESH_MS = 13 * 60 * 1000;

function headers(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "GraveEaterMadison-Actions-Watchdog",
  };
}

async function dispatchIfStale(workflow, env) {
  const base = `${API}/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/actions/workflows/${workflow}`;
  const auth = headers(env.GITHUB_TOKEN);

  // If GitHub's own schedule has already created a recent run, do nothing.
  // This makes Cloudflare a watchdog/fallback rather than a duplicate scheduler.
  const listResponse = await fetch(`${base}/runs?branch=${env.GITHUB_REF}&per_page=1`, {
    headers: auth,
  });

  if (!listResponse.ok) {
    const body = await listResponse.text();
    throw new Error(`Could not inspect ${workflow}: HTTP ${listResponse.status}: ${body}`);
  }

  const data = await listResponse.json();
  const latest = data.workflow_runs?.[0];

  if (latest) {
    const age = Date.now() - Date.parse(latest.created_at);
    const active = ["queued", "in_progress", "waiting", "requested"].includes(latest.status);

    if (active) {
      console.log(`SKIP ${workflow}: run #${latest.run_number} is ${latest.status}`);
      return { workflow, action: "skipped-active", run_id: latest.id };
    }

    if (Number.isFinite(age) && age >= 0 && age < FRESH_MS) {
      console.log(`SKIP ${workflow}: latest run is ${Math.round(age / 60000)} minutes old`);
      return { workflow, action: "skipped-recent", run_id: latest.id };
    }
  }

  const response = await fetch(`${base}/dispatches`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ ref: env.GITHUB_REF }),
  });

  if (response.status !== 204) {
    const body = await response.text();
    throw new Error(`Dispatch failed for ${workflow}: HTTP ${response.status}: ${body}`);
  }

  console.log(`DISPATCHED ${workflow} on ${env.GITHUB_REF}`);
  return { workflow, action: "dispatched" };
}

async function runWatchdog(env, cron) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO || !env.GITHUB_REF) {
    throw new Error("Missing GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO, or GITHUB_REF configuration");
  }

  console.log(`Watchdog started. Cron: ${cron || "manual"}`);
  const results = [];

  // Sequential calls keep API traffic predictable and make logs easy to read.
  for (const workflow of WORKFLOWS) {
    try {
      results.push(await dispatchIfStale(workflow, env));
    } catch (error) {
      console.error(error.message);
      results.push({ workflow, action: "error", error: error.message });
    }
  }

  const failures = results.filter((item) => item.action === "error");
  console.log(`Watchdog finished: ${results.length - failures.length}/${results.length} checks completed`);

  if (failures.length) {
    throw new Error(`${failures.length} workflow watchdog check(s) failed`);
  }
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runWatchdog(env, controller.cron));
  },

  async fetch() {
    return new Response("Actions watchdog is deployed. Scheduled dispatches are handled by Cron Triggers.", {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  },
};
