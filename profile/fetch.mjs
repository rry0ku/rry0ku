import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, "config.json");
const OUTPUT_PATH = path.join(__dirname, "data", "github.json");

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4
};

const USER_QUERY = `
  query ProfileData($login: String!, $after: String) {
    user(login: $login) {
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      allRepos: repositories(ownerAffiliations: [OWNER], privacy: PUBLIC) {
        totalCount
      }
      repositories(
        ownerAffiliations: [OWNER]
        privacy: PUBLIC
        first: 100
        after: $after
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          isFork
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
              weekday
            }
          }
        }
      }
    }
  }
`;

async function queryGitHub(token, username, after = null) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${username}-profile-cards`
    },
    body: JSON.stringify({
      query: USER_QUERY,
      variables: { login: username, after }
    })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL HTTP ${response.status}: ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${payload.errors.map((e) => e.message).join("; ")}`);
  }
  if (!payload.data?.user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }
  return payload.data.user;
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log("No GITHUB_TOKEN found. Skipping GitHub API fetch; render.mjs will use labeled sample data.");
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const username = config.username;

  let after = null;
  let firstPage = null;
  let totalStars = 0;
  const languageTotals = new Map();

  do {
    const user = await queryGitHub(token, username, after);
    if (!firstPage) firstPage = user;

    for (const repo of user.repositories.nodes || []) {
      totalStars += repo.stargazerCount || 0;
      // Exclude forks from language byte totals so upstream forks do not skew percentages.
      if (!repo.isFork && repo.languages?.edges) {
        for (const edge of repo.languages.edges) {
          if (!edge?.node?.name || !edge.size) continue;
          const prev = languageTotals.get(edge.node.name) || { size: 0, color: edge.node.color || null };
          prev.size += edge.size;
          languageTotals.set(edge.node.name, prev);
        }
      }
    }

    after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (after);

  const languages = [...languageTotals.entries()]
    .map(([name, info]) => ({ name, size: info.size, color: info.color }))
    .sort((a, b) => b.size - a.size);

  const collection = firstPage.contributionsCollection;
  const calendar = collection.contributionCalendar;

  const output = {
    fetchedAt: new Date().toISOString(),
    username,
    isSample: false,
    stats: {
      commits: (collection.totalCommitContributions || 0) + (collection.restrictedContributionsCount || 0),
      prs: firstPage.pullRequests?.totalCount || 0,
      issues: firstPage.issues?.totalCount || 0,
      stars: totalStars,
      repos: firstPage.allRepos?.totalCount || 0,
      followers: firstPage.followers?.totalCount || 0
    },
    languages,
    calendar: {
      totalContributions: calendar.totalContributions || 0,
      weeks: (calendar.weeks || []).map((week) => ({
        days: (week.contributionDays || []).map((day) => ({
          date: day.date,
          count: day.contributionCount || 0,
          level: LEVEL_MAP[day.contributionLevel] ?? 0,
          weekday: day.weekday
        }))
      }))
    }
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`Saved GitHub profile data for ${username} to profile/data/github.json.`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
