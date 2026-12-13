const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;

if (!token || !repository) {
  throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
}

const [owner, currentRepo] = repository.split("/");
const projects = [];

for (let page = 1; page <= 5 && projects.length < 5; page += 1) {
  const url = new URL(`https://api.github.com/users/${owner}/repos`);
  url.search = new URLSearchParams({
    type: "owner",
    sort: "pushed",
    direction: "desc",
    per_page: "100",
    page: String(page),
  });

  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "GraveEaterMadison-Recent-Projects",
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}: ${await response.text()}`);
  }

  const repos = await response.json();
  for (const repo of repos) {
    if (repo.full_name.toLowerCase() === `${owner}/${currentRepo}`.toLowerCase()) continue;
    if (repo.fork || repo.private) continue;
    projects.push(repo);
  }
  if (repos.length < 100) break;
}

projects.sort((a, b) => Date.parse(b.pushed_at || 0) - Date.parse(a.pushed_at || 0));
const top = projects.slice(0, 5);
const lines = top.length
  ? top.map((repo) => {
      const description = (repo.description || "").split(String.fromCharCode(10)).join(" ").split(String.fromCharCode(13)).join(" ").replaceAll("|", " ").trim().slice(0, 120);
      const language = repo.language ? ` · ${repo.language}` : "";
      const pushed = repo.pushed_at ? new Date(repo.pushed_at).toISOString().slice(0, 10) : "date unavailable";
      return `- [${repo.name}](${repo.html_url}) — ${description || "No description"}${language} · pushed ${pushed}`;
    })
  : ["_No eligible public repositories found._"];

const readme = await (await import("node:fs/promises")).readFile("README.md", "utf8");
const start = "<!--RECENT:START-->";
const end = "<!--RECENT:END-->";
const startIndex = readme.indexOf(start);
const endIndex = readme.indexOf(end);
if (startIndex < 0 || endIndex < 0 || endIndex < startIndex) {
  throw new Error("README.md is missing the RECENT markers");
}

const replacement = [start, ...lines, end].join(String.fromCharCode(10));
const updated = readme.slice(0, startIndex) + replacement + readme.slice(endIndex + end.length);
if (updated === readme) {
  console.log("Recently updated projects are unchanged.");
} else {
  await (await import("node:fs/promises")).writeFile("README.md", updated, "utf8");
  console.log(`Updated README with ${top.length} recently pushed public repositories.`);
}
