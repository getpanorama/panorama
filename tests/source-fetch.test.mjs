// SPDX-License-Identifier: Apache-2.0
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { assertNotShrunk, fetchSource } from "../sources/shared/fetch.mjs";

// A local server: no test here touches the network.
const hits = {};
let server;
let base;

before(async () => {
  server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    const attempt = (hits[path] = (hits[path] ?? 0) + 1);
    if (path === "/ok") return response.end("content");
    if (path === "/flaky") return attempt < 3 ? response.writeHead(503, { "retry-after": "0" }).end() : response.end("recovered");
    if (path === "/missing") return response.writeHead(404).end();
    if (path === "/down") return response.writeHead(500).end();
    if (path === "/silent") return; // never answers
    if (path === "/stalls") return response.writeHead(200).write("partial"); // headers, then nothing
    if (path === "/cut") {
      response.writeHead(200, { "content-length": "100" });
      return response.write("short", () => response.destroy());
    }
    return response.end("x".repeat(2000));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const get = (path, options) => fetchSource(`${base}${path}`, { retryDelayMs: 5, ...options });

test("a successful response returns its bytes, and temporary failures are retried", async () => {
  assert.equal((await get("/ok")).bytes.toString(), "content");
  assert.equal((await get("/flaky")).bytes.toString(), "recovered");
  assert.equal(hits["/flaky"], 3);
});

test("permanent failures fail at once and persistent ones stop after the last attempt", async () => {
  await assert.rejects(get("/missing"), /\/missing: HTTP 404/);
  assert.equal(hits["/missing"], 1);
  assert.equal((await get("/missing", { notFoundOk: true })).status, 404);
  await assert.rejects(get("/down"), /HTTP 500/);
  assert.equal(hits["/down"], 3);
});

test("silence, a stalled body, a cut connection and an oversized body are all errors", async () => {
  await assert.rejects(get("/silent", { timeoutMs: 100, attempts: 2 }), /no complete response in 100 ms/);
  assert.equal(hits["/silent"], 2);
  await assert.rejects(get("/stalls", { timeoutMs: 100, attempts: 1 }), /no complete response/);
  await assert.rejects(get("/cut", { attempts: 1 }), /\/cut: /);
  await assert.rejects(get("/big", { maxBytes: 1000 }), /larger than 1000 bytes/);
  assert.equal(hits["/big"], 1);
});

test("a shrunken dataset is refused unless the maintainer allows it", () => {
  assertNotShrunk("data", undefined, 0);
  assertNotShrunk("data", 100, 96);
  assert.throws(() => assertNotShrunk("data", 100, 94), /down from 100/);
  process.env.PANORAMA_ALLOW_SHRINK = "1";
  try { assertNotShrunk("data", 100, 1); } finally { delete process.env.PANORAMA_ALLOW_SHRINK; }
});
