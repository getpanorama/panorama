// SPDX-License-Identifier: Apache-2.0
// Preloaded into importer processes: serves recorded files and forbids real network access.
import { readFileSync } from "node:fs";

const routes = JSON.parse(readFileSync(process.env.PANORAMA_FETCH_ROUTES, "utf8"));
// A POST body (a long query) is matched too, after the URL.
globalThis.fetch = async (input, init = {}) => {
  const url = typeof init.body === "string" ? `${input}\n${decodeURIComponent(init.body.replace(/\+/g, " "))}` : String(input);
  const route = routes.find(({ match }) => match.every((part) => url.includes(part)));
  if (!route) throw new Error(`Unexpected network request in test: ${url.slice(0, 300)}`);
  return new Response(readFileSync(route.file), { status: route.status ?? 200, headers: { "last-modified": "Fri, 11 Dec 2026 02:47:34 GMT", etag: '"fixture"' } });
};
