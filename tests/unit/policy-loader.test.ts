import assert from "node:assert/strict";
import test from "node:test";
import { parsePolicyDocument } from "../../packages/core/src/index.js";

test("parses the small AgentGuard YAML policy shape", () => {
  const parsed = parsePolicyDocument(`
profile: strict
filesystem:
  default: deny
  allow:
    - ./src
    - "./tests"
shell:
  default: require_approval
  deny:
    - rm -rf
mcp:
  deny_unpinned_packages: true
`);

  assert.equal(parsed.profile, "strict");
  assert.deepEqual((parsed.filesystem as { allow: string[] }).allow, ["./src", "./tests"]);
  assert.deepEqual((parsed.shell as { deny: string[] }).deny, ["rm -rf"]);
  assert.equal((parsed.mcp as { deny_unpinned_packages: boolean }).deny_unpinned_packages, true);
});
