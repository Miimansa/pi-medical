// Exercises installation and launch from a checkout without running npm or a model.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

function fixture(t) {
	const directory = mkdtempSync(join(tmpdir(), "miipi-install-"));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const repo = join(directory, "checkout with spaces");
	const bin = join(directory, "user bin");
	const tools = join(directory, "tools");
	const cwd = join(directory, "claims workspace");
	for (const path of [repo, bin, tools, cwd]) mkdirSync(path);
	for (const name of ["install.sh", "miipi"]) {
		copyFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(repo, name));
		chmodSync(join(repo, name), 0o755);
	}
	writeFileSync(join(tools, "npm"), `#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
appendFileSync("npm-calls.jsonl", JSON.stringify(process.argv.slice(2)) + "\\n");
if (process.argv[2] === "run") {
  mkdirSync("packages/coding-agent/dist/bundle", { recursive: true });
  writeFileSync("packages/coding-agent/dist/bundle/cli.js", 'console.log(JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2)}));process.exit(process.argv.includes("--exit-seven")?7:0);');
}
`, { mode: 0o755 });
	const env = { ...process.env, PATH: `${tools}:${dirname(process.execPath)}:${process.env.PATH}` };
	return { repo, bin, cwd, env };
}

function install(f) {
	return spawnSync("bash", [join(f.repo, "install.sh"), "--bin-dir", f.bin], {
		cwd: f.cwd, env: f.env, encoding: "utf8",
	});
}

test("installs with scripts disabled and launches from another directory with intact arguments", { skip: process.platform === "win32" }, (t) => {
	const f = fixture(t);
	const result = install(f);
	assert.equal(result.status, 0, result.stderr);
	assert.equal(readlinkSync(join(f.bin, "miipi")), join(f.repo, "miipi"));
	assert.deepEqual(readFileSync(join(f.repo, "npm-calls.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line)), [
		["ci", "--ignore-scripts"], ["run", "build"],
	]);
	const launched = spawnSync(join(f.bin, "miipi"), ["a prompt with spaces", "--provider", "local-inkling"], {
		cwd: f.cwd, env: f.env, encoding: "utf8",
	});
	assert.equal(launched.status, 0, launched.stderr);
	assert.deepEqual(JSON.parse(launched.stdout), {
		cwd: f.cwd,
		args: ["-e", join(f.repo, "packages/coding-agent/examples/extensions/miimansa-claims"), "a prompt with spaces", "--provider", "local-inkling"],
	});
	assert.equal(install(f).status, 0);
});

test("refuses to overwrite another command before installing dependencies", { skip: process.platform === "win32" }, (t) => {
	const f = fixture(t);
	writeFileSync(join(f.bin, "miipi"), "existing command");
	const result = install(f);
	assert.notEqual(result.status, 0);
	assert.match(result.stderr, /Refusing to replace/);
	assert.equal(readFileSync(join(f.bin, "miipi"), "utf8"), "existing command");
	assert.equal(existsSync(join(f.repo, "npm-calls.jsonl")), false);
});

test("reports an unbuilt checkout and preserves the agent exit status after installation", { skip: process.platform === "win32" }, (t) => {
	const f = fixture(t);
	const missing = spawnSync(join(f.repo, "miipi"), [], { env: f.env, encoding: "utf8" });
	assert.equal(missing.status, 1);
	assert.match(missing.stderr, /not built/);
	assert.equal(install(f).status, 0);
	assert.equal(spawnSync(join(f.bin, "miipi"), ["--exit-seven"], { env: f.env }).status, 7);
});
