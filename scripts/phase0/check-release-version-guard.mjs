import fs from 'node:fs';

function parsePositiveVersionCode(rawText, label) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`INVALID_${label}_JSON`);
  }
  const code = data?.versionCode;
  if (!Number.isSafeInteger(code) || code <= 0) {
    throw new Error(`INVALID_${label}_VERSION`);
  }
  return code;
}

export async function verifyReleaseVersion({
  candidateJsonText,
  branchJsonText,
  pagesUrl,
  timeoutMs = 15000,
  fetchImpl = globalThis.fetch,
}) {
  const candidateCode = parsePositiveVersionCode(candidateJsonText, 'CANDIDATE');
  const branchCode = parsePositiveVersionCode(branchJsonText, 'BRANCH');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let pagesText;
  try {
    const res = await fetchImpl(pagesUrl, {
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      throw new Error(`PAGES_HTTP_${res.status}`);
    }
    pagesText = await res.text();
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('PAGES_HTTP_')) throw err;
    throw new Error(`PAGES_FETCH_FAILED:${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }

  const pagesCode = parsePositiveVersionCode(pagesText, 'LIVE');

  // Cross-check live GitHub Pages response against authoritative gh-pages branch metadata.
  if (pagesCode !== branchCode) {
    throw new Error(`INCONSISTENT_PRODUCTION_METADATA:pages=${pagesCode}:branch=${branchCode}`);
  }

  if (candidateCode <= branchCode) {
    throw new Error(`STALE_RELEASE_CANDIDATE:candidate=${candidateCode}:live=${branchCode}`);
  }

  return { candidateCode, liveCode: branchCode, pagesCode };
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : null;
  };
  const candidatePath = getArg('--candidate') || './dist/version.json';
  const branchPath = getArg('--branch-json');
  const pagesUrl = getArg('--pages-url');
  if (!branchPath || !pagesUrl) {
    console.error('Usage: check-release-version-guard.mjs --candidate <path> --branch-json <path> --pages-url <url>');
    process.exit(1);
  }
  const result = await verifyReleaseVersion({
    candidateJsonText: fs.readFileSync(candidatePath, 'utf8'),
    branchJsonText: fs.readFileSync(branchPath, 'utf8'),
    pagesUrl,
  });
  console.log(`version_guard=PASS candidate=${result.candidateCode} live=${result.liveCode} pages=${result.pagesCode}`);
}
