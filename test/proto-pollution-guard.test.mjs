import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PROTO_GUARD_ENV, planProtoGuard } from "../scripts/lib/proto-pollution-guard.mjs";

const PROJECT_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BUILDER = join(PROJECT_ROOT, "scripts/build-static-data.mjs");

test("planProtoGuard continues when the __proto__ accessor is already removed", () => {
  assert.deepEqual(
    planProtoGuard({ protoAccessorPresent: false, scriptPath: BUILDER }),
    { action: "continue" },
  );
});

test("planProtoGuard re-execs with --disable-proto=delete and keeps other Node flags and args", () => {
  const plan = planProtoGuard({
    protoAccessorPresent: true,
    env: { PATH: "/usr/bin" },
    execArgv: ["--max-old-space-size=2048", "--disable-proto=throw"],
    scriptPath: BUILDER,
    args: ["--force=true"],
  });

  assert.equal(plan.action, "reexec");
  assert.deepEqual(plan.nodeArgs, [
    "--max-old-space-size=2048",
    "--disable-proto=delete",
    BUILDER,
    "--force=true",
  ]);
  assert.equal(plan.env[PROTO_GUARD_ENV], "1");
  assert.equal(plan.env.PATH, "/usr/bin");
});

test("planProtoGuard fails closed instead of looping when the re-exec did not remove the accessor", () => {
  const plan = planProtoGuard({
    protoAccessorPresent: true,
    env: { [PROTO_GUARD_ENV]: "1" },
    scriptPath: BUILDER,
  });

  assert.equal(plan.action, "fail");
  assert.match(plan.message, /Refusing to parse the upstream workbook/u);
});

function runBuilder(nodeArgs, env = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [...nodeArgs, BUILDER, "--onUnchanged=bogus"], {
      cwd: PROJECT_ROOT,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", rejectPromise);
    child.on("close", (code) => resolvePromise({ code, stdout, stderr }));
  });
}

test("builder re-execs itself under the guard and still reports argument errors", async () => {
  const result = await runBuilder([]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Invalid --onUnchanged value "bogus"/u);
});

test("builder refuses to run when the guard marker is set but the accessor is still present", async () => {
  const result = await runBuilder([], { [PROTO_GUARD_ENV]: "1" });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Refusing to parse the upstream workbook/u);
  assert.doesNotMatch(result.stderr, /Invalid --onUnchanged/u);
});

test("builder runs directly when started with --disable-proto=delete", async () => {
  const result = await runBuilder(["--disable-proto=delete"]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Invalid --onUnchanged value "bogus"/u);
});
