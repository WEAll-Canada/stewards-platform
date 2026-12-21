// Loads tests/fixtures/sample-data.sql (sample people, circles and content) into the
// throwaway test database, once per test run, before any test talks to the site.
// The sample data is test-only: it is never loaded on the local preview, staging or production.
// Every spec file imports this module first.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const stateDir = resolve(process.env.LOCAL_STATE_DIR ?? ".wrangler/test-state");
const fixture = resolve("tests/fixtures/sample-data.sql");
const lockDir = join(stateDir, "sample-data.lock");
const doneFile = join(stateDir, "sample-data.done");

function sleep(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

if (!existsSync(doneFile)) {
  let owner = false;
  try {
    mkdirSync(lockDir);
    owner = true;
  } catch {
    // Another test worker is loading it; wait below.
  }
  if (owner) {
    execSync(`npx wrangler d1 execute DB --local --persist-to "${stateDir}" --file "${fixture}"`, {
      stdio: "pipe",
    });
    writeFileSync(doneFile, new Date().toISOString());
  } else {
    const deadline = Date.now() + 180_000;
    while (!existsSync(doneFile)) {
      if (Date.now() > deadline) throw new Error("Timed out waiting for test sample data to load.");
      sleep(250);
    }
  }
}
