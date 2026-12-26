// Downloads one of the site's files, for the page's worker (../ui/worker.ts).

/** Pauses before each new try, in ms: right after an update, a new file can be missing for a few seconds. */
export const PAUSES = [500, 1500, 4000];

export const OUTDATED = "This page may be older than the site. Reload it to get the current version.";

/** Fetches `path`, trying again when it fails. */
export async function fetched(path: string, get: typeof fetch = fetch, pauses = PAUSES): Promise<Response> {
  let why = "";
  for (let i = 0; i <= pauses.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, pauses[i - 1]));
    try {
      // Later tries skip the browser's cache, which may have kept the failure.
      const res = await get(path, i > 0 ? { cache: "reload" } : {});
      if (res.ok) return res;
      why = res.status === 404 ? `it isn't there. ${OUTDATED}` : `error ${res.status}`;
    } catch (e) {
      why = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Couldn't download ${path}: ${why}`);
}
