// Boost make.fun's newest posts on X — entry program (Node 22, stdlib only).
//
// What this program does, and nothing else:
//   1. Reads POSTS.json next to itself (the repository root in the grader).
//   2. Checks the file the way the gate will: it must be a JSON object of at
//      most 16384 bytes whose "posts" list holds 1 to 4 addresses of X posts,
//      each of the shape https://x.com/<handle>/status/<digits> (twitter.com,
//      www./mobile. and /i/web/status/ spellings read the same), no address
//      named twice, no placeholder tokens left in it.
//   3. Copies the checked file to /output/POSTS.json and writes a small
//      validation summary beside it as /output/summary.json.
//
// It never touches the network, never reads the environment for secrets, and
// never writes anything about the posts' counts: the house reads the posts
// themselves from X and writes /output/posts.counts.json after this program
// runs. Run it locally with:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const MAX_POSTS_BYTES = 16384;
const MAX_POSTS = 4;

// One X post address, as X shows it. The id is digits only; a query string
// or fragment after it is read past by the gate, so it is allowed here too.
const POST_URL = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/(?:i\/web\/status\/|[A-Za-z0-9_]+\/status\/)([0-9]+)(?:[?#].*)?$/;

function fail(message: string): never {
  console.error(`POSTS.json invalid: ${message}`);
  process.exit(1);
}

function readPostsFile(): { raw: Buffer; parsed: unknown } {
  const sourcePath = join(BOT_DIR, "POSTS.json");
  let raw: Buffer;
  try {
    raw = readFileSync(sourcePath);
  } catch (err) {
    fail(`could not be read from ${sourcePath}: ${(err as Error).message}`);
  }
  if (raw!.length > MAX_POSTS_BYTES) {
    fail(`is ${raw!.length} bytes, over the ${MAX_POSTS_BYTES} byte cap`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw!.toString("utf8"));
  } catch (err) {
    fail(`is not valid JSON: ${(err as Error).message}`);
  }
  return { raw: raw!, parsed };
}

function extractPostIds(parsed: unknown): string[] {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    fail("must be a JSON object of the shape {\"posts\": [...]}");
  }
  const posts = (parsed as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) {
    fail("\"posts\" must be a list of X post addresses");
  }
  if (posts.length < 1 || posts.length > MAX_POSTS) {
    fail(`lists ${posts.length} posts, but the list must hold 1 to ${MAX_POSTS}`);
  }
  const ids: string[] = [];
  for (const item of posts) {
    if (typeof item !== "string") {
      fail(`a list item is not a string: ${JSON.stringify(item)}`);
    }
    if (item.includes("<") || item.includes(">")) {
      fail(`still holds a placeholder token, replace it with a real post address: ${item}`);
    }
    const match = POST_URL.exec(item.trim());
    if (match === null) {
      fail(`is not an X post address (https://x.com/<handle>/status/<id>): ${item}`);
    }
    ids.push(match[1]);
  }
  const unique = new Set(ids);
  if (unique.size !== ids.length) {
    fail("names the same post twice (the same id in any spelling counts once)");
  }
  return ids;
}

const { parsed } = readPostsFile();
const postIds = extractPostIds(parsed);

mkdirSync(OUTPUT_DIR, { recursive: true });

// A stale counts file from an earlier local run must never be mistaken for
// the house's fresh reading: the house writes /output/posts.counts.json
// itself after this program runs, so drop any local copy before we start.
try {
  rmSync(join(OUTPUT_DIR, "posts.counts.json"), { force: true });
} catch {
  // Nothing to drop; the copy below is unaffected.
}

copyFileSync(join(BOT_DIR, "POSTS.json"), join(OUTPUT_DIR, "POSTS.json"));

// Read the copy back and check it byte for byte: a copy that differs from
// the checked source must fail loudly instead of reaching the gate.
const copied = readFileSync(join(OUTPUT_DIR, "POSTS.json"));
const source = readFileSync(join(BOT_DIR, "POSTS.json"));
if (!copied.equals(source)) {
  fail("the copy written to /output differs from the checked POSTS.json");
}

const summary = {
  file: "POSTS.json",
  posts: postIds.length,
  post_ids: postIds,
  bytes: statSync(join(BOT_DIR, "POSTS.json")).size,
  valid: true,
  checked_at: new Date().toISOString(),
};
writeFileSync(join(OUTPUT_DIR, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");

console.log(`POSTS.json OK: ${postIds.length} post(s) validated, copied to ${OUTPUT_DIR}`);
