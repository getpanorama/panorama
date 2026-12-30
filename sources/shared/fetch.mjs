// SPDX-License-Identifier: Apache-2.0
// Downloads for the importers: every request has a time limit, a size limit and a bounded number of retries.
import { setTimeout as delay } from "node:timers/promises";

const retryable = new Set([408, 429, 500, 502, 503, 504]);

export class SourceError extends Error {}

async function readBody(response, maxBytes, label) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > maxBytes) throw new SourceError(`${label}: response is larger than ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Returns `{ status, headers, bytes }`. The time limit covers the body too. Network failures, timeouts and
 * temporary HTTP statuses are retried; anything else fails at once. `notFoundOk` returns 404 to the caller. A `body`
 * (a string) is sent with POST, for queries too long for a URL.
 */
export async function fetchSource(url, { headers = {}, body, timeoutMs = 60_000, attempts = 3, retryDelayMs = 1_000, maxBytes = 64 * 1024 * 1024, notFoundOk = false } = {}) {
  const { host, pathname } = new URL(url);
  const label = `${host}${pathname}`;
  for (let attempt = 1; ; attempt += 1) {
    let wait = retryDelayMs * 2 ** (attempt - 1);
    let response;
    let failure;
    try {
      response = await fetch(url, { headers: { "user-agent": "Panorama-data-importer/0.2", ...headers }, ...(body === undefined ? {} : { method: "POST", body }), signal: AbortSignal.timeout(timeoutMs) });
      if (response.ok || (notFoundOk && response.status === 404)) {
        return { status: response.status, headers: response.headers, bytes: await readBody(response, maxBytes, label) };
      }
    } catch (error) {
      if (error instanceof SourceError) throw error;
      const reason = error.name === "TimeoutError" ? `no complete response in ${timeoutMs} ms` : error.cause?.code ?? error.cause?.message ?? error.message;
      failure = new SourceError(`${label}: ${reason}`, { cause: error });
    }
    if (!failure) {
      await response.body?.cancel().catch(() => {});
      failure = new SourceError(`${label}: HTTP ${response.status}`);
      if (!retryable.has(response.status)) throw failure;
      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter > 0) wait = Math.min(retryAfter * 1_000, 30_000);
    }
    if (attempt >= attempts) throw failure;
    await delay(wait);
  }
}

/** A truncated or filtered response must not silently replace a larger snapshot. */
export function assertNotShrunk(label, previous, next, minimumRatio = 0.95) {
  if (!previous || next >= previous * minimumRatio || process.env.PANORAMA_ALLOW_SHRINK === "1") return;
  throw new SourceError(`${label}: the source returned ${next} records, down from ${previous}; the snapshot was not changed. `
    + "If the reduction is real, run again with PANORAMA_ALLOW_SHRINK=1 and review the diff.");
}
