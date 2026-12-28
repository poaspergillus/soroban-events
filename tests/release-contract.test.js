import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("package declares v3.2.0 release metadata", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.version, "3.2.0");
  assert.equal(pkg.engines?.node, ">=22.12.0");
});

test("package lock matches v3.2.0", async () => {
  const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
  assert.equal(lock.version, "3.2.0");
  assert.equal(lock.packages?.[""]?.version, "3.2.0");
});

test("changelog documents v3.2.0", async () => {
  const changelog = await readFile("CHANGELOG.md", "utf8");
  assert.match(changelog, /^## \[3\.2\.0\] - 2026-12-28/m);
  assert.match(changelog, /^## \[3\.1\.0\] - 2026-12-25/m);
});

test("README documents the unreleased v3.0.0 boundary", async () => {
  const readme = await readFile("README.md", "utf8");
  assert.match(readme, /## v3\.0\.0/);
  assert.doesNotMatch(readme, /currently unreleased/i);
  assert.match(readme, /SqliteEventStore/);
});
