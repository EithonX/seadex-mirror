import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { replaceDirectoryAtomically } from "../scripts/lib/atomic-directory.mjs";

test("replaceDirectoryAtomically swaps a staged snapshot", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "seadex-atomic-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "mirror-data");
  const staged = join(root, ".mirror-data.tmp");
  await mkdir(target);
  await mkdir(staged);
  await writeFile(join(target, "value"), "old");
  await writeFile(join(staged, "value"), "new");

  await replaceDirectoryAtomically(staged, target);
  assert.equal(await readFile(join(target, "value"), "utf8"), "new");
});

test("replaceDirectoryAtomically rejects a non-directory staging path", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "seadex-atomic-invalid-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "mirror-data");
  const staged = join(root, ".mirror-data.tmp");
  await mkdir(target);
  await writeFile(staged, "not a directory");

  await assert.rejects(replaceDirectoryAtomically(staged, target), /not a directory/u);
  assert.equal(await readFile(staged, "utf8"), "not a directory");
});

test("replaceDirectoryAtomically retries transient Windows EPERM lock errors before succeeding", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "seadex-atomic-retry-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "mirror-data");
  const staged = join(root, ".mirror-data.tmp");
  await mkdir(target);
  await mkdir(staged);
  await writeFile(join(target, "value"), "old");
  await writeFile(join(staged, "value"), "new");

  let attempts = 0;
  await replaceDirectoryAtomically(staged, target, {
    platform: "win32",
    retryDelaysMs: [1, 1, 1],
    sleepImpl: async () => {},
    renameImpl: async (from, to) => {
      attempts += 1;
      if (attempts <= 2) {
        const err = new Error("EPERM: operation not permitted");
        err.code = "EPERM";
        throw err;
      }
      return rename(from, to);
    },
  });

  assert.equal(attempts, 4);
  assert.equal(await readFile(join(target, "value"), "utf8"), "new");
});

test("replaceDirectoryAtomically syncs in place on Windows when target directory rename stays EPERM-locked", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "seadex-atomic-win-fallback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "mirror-data");
  const staged = join(root, ".mirror-data.tmp");
  await mkdir(join(target, "entries"), { recursive: true });
  await mkdir(join(staged, "entries"), { recursive: true });

  await writeFile(join(target, "status.json"), '{"v":1}\n');
  await writeFile(join(target, "sheet.json"), '{"obsolete":true}\n');
  await writeFile(join(target, "entries", "1.json"), '{"old":1}\n');
  await writeFile(join(target, "entries", "99.json"), '{"stale":99}\n');

  await writeFile(join(staged, "status.json"), '{"v":2}\n');
  await writeFile(join(staged, "manifest.json"), '{"ok":true}\n');
  await writeFile(join(staged, "entries", "1.json"), '{"new":1}\n');
  await writeFile(join(staged, "entries", "2.json"), '{"new":2}\n');

  await replaceDirectoryAtomically(staged, target, {
    platform: "win32",
    retryDelaysMs: [1, 1],
    sleepImpl: async () => {},
    renameImpl: async () => {
      const err = new Error("EPERM: operation not permitted");
      err.code = "EPERM";
      throw err;
    },
  });

  assert.equal(await readFile(join(target, "status.json"), "utf8"), '{"v":2}\n');
  assert.equal(await readFile(join(target, "manifest.json"), "utf8"), '{"ok":true}\n');
  assert.equal(await readFile(join(target, "entries", "1.json"), "utf8"), '{"new":1}\n');
  assert.equal(await readFile(join(target, "entries", "2.json"), "utf8"), '{"new":2}\n');
  await assert.rejects(access(join(target, "sheet.json")));
  await assert.rejects(access(join(target, "entries", "99.json")));
  await assert.rejects(access(staged));
});

test("replaceDirectoryAtomically does not fall back to in-place sync on non-Windows platforms", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "seadex-atomic-linux-eperm-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = join(root, "mirror-data");
  const staged = join(root, ".mirror-data.tmp");
  await mkdir(target);
  await mkdir(staged);
  await writeFile(join(target, "value"), "old");
  await writeFile(join(staged, "value"), "new");

  await assert.rejects(
    replaceDirectoryAtomically(staged, target, {
      platform: "linux",
      sleepImpl: async () => {},
      renameImpl: async () => {
        const err = new Error("EPERM: operation not permitted");
        err.code = "EPERM";
        throw err;
      },
    }),
    /EPERM/u,
  );
  assert.equal(await readFile(join(target, "value"), "utf8"), "old");
});
