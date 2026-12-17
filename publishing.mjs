import { validateSnapshot } from "./progress.mjs";

const contents = "https://api.github.com/repos/KHRI-PWD/Road-Prioritization-Progress-/contents/progress.json";
const encode = data => {
  const bytes = new TextEncoder().encode(JSON.stringify(data) + "\n");
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export class PublishingAccessError extends Error {}

function checkAccess(response) {
  if (response.status === 401 || response.status === 403) {
    throw new PublishingAccessError(`GitHub refused this token (HTTP ${response.status}). Check that it is active and has Contents read and write access.`);
  }
}

export async function publishSnapshot(preview, baseline, token, request = fetch) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const current = await request(`${contents}?ref=main`, { headers, cache: "no-store", redirect: "error" });
  checkAccess(current);
  if (!current.ok) throw new Error(`GitHub could not read the shared results (HTTP ${current.status}). Check the token and repository access.`);
  const file = await current.json();
  const decoded = new TextDecoder().decode(Uint8Array.from(atob(file.content), ch => ch.charCodeAt(0)));
  const latest = validateSnapshot(JSON.parse(decoded));
  if (JSON.stringify(latest) !== JSON.stringify(baseline)) {
    throw new Error("Newer results already exist in GitHub. Wait for the shared dashboard to update, then reload and upload your ZIP again.");
  }
  const snapshot = validateSnapshot({ ...preview, publishedAt: new Date().toISOString() });
  const saved = await request(contents, {
    method: "PUT", headers: { ...headers, "Content-Type": "application/json" }, redirect: "error",
    body: JSON.stringify({
      message: "Publish road prioritisation progress",
      branch: "main", sha: file.sha, content: encode(snapshot),
    }),
  });
  checkAccess(saved);
  if (saved.status === 409) throw new Error("Another publisher updated the results first. Reload the shared dashboard before retrying.");
  if (!saved.ok) throw new Error(`GitHub could not publish the results (HTTP ${saved.status}). Check Contents write access.`);
  return snapshot;
}

export async function waitForSnapshot(expected, request = fetch, attempts = 16, interval = 5000) {
  const deadline = Date.parse(expected.publishedAt);
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, interval));
    try {
      const response = await request(`./progress.json?check=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) continue;
      const live = validateSnapshot(await response.json());
      if (Date.parse(live.publishedAt) >= deadline) return live;
    } catch {
      // Pages may briefly fail or return an older version while rebuilding.
    }
  }
  return null;
}
