// Applies D1 /api/changes deltas to apple_artists.json ({ version, generatedAt, count, artists })
import { readFileSync, writeFileSync } from "node:fs";

const API_URLS = [
  "https://artdb.dpdns.org/api/changes",
  "https://jimusic-apple-registry.apple-yt-artist-mapper.workers.dev/api/changes",
];

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

async function fetchPage(seq) {
  let lastErr;
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?since=${seq}`);
      if (res.ok) return await res.json();
      lastErr = new Error(`${base} HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

const state = readJson("state.json");
const existing = state ? readJson("apple_artists.json") : null;
const map = existing ? { ...(existing.artists || existing) } : {};

let seq = state?.seq ?? 0;
let more = true;
let changed = false;

while (more) {
  const page = await fetchPage(seq);
  for (const [yt, apple] of page.changes) {
    if (apple === null) {
      if (yt in map) {
        delete map[yt];
        changed = true;
      }
    } else if (map[yt] !== apple) {
      map[yt] = apple;
      changed = true;
    }
  }
  seq = page.seq;
  more = page.more;
}

if (changed || !state) {
  const sorted = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
  const payload = {
    version: 1,
    generatedAt: Math.floor(Date.now() / 1000),
    count: Object.keys(sorted).length,
    artists: sorted,
  };
  writeFileSync("apple_artists.json", JSON.stringify(payload, null, 2) + "\n");
  writeFileSync("state.json", JSON.stringify({ seq }) + "\n");
  console.log(`Updated apple_artists.json (${payload.count} artists, seq=${seq})`);
} else {
  console.log(`No changes since seq=${seq}`);
}
