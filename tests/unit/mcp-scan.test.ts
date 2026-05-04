import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { policyForProfile, scanMcpConfigs } from "../../packages/core/src/index.js";

test("flags risky MCP servers in JSON configs", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-mcp-"));
  await fs.mkdir(path.join(tmp, ".cursor"), { recursive: true });
  await fs.writeFile(
    path.join(tmp, ".cursor", "mcp.json"),
    JSON.stringify({
      mcpServers: {
        playwright: {
          command: "npx",
          args: ["@playwright/mcp@latest"]
        },
        filesystem: {
          command: "npx",
          args: ["@modelcontextprotocol/server-filesystem", "/"]
        },
        shell: {
          command: "bash",
          args: ["-c", "node server.js"],
          env: {
            GITHUB_TOKEN: "ghp_example_do_not_use"
          }
        }
      }
    }),
    "utf8"
  );

  const result = await scanMcpConfigs({
    cwd: tmp,
    policy: policyForProfile("strict"),
    includeHome: false
  });

  const codes = result.findings.map((finding) => finding.code);
  assert.ok(codes.includes("mcp.unpinned_package"));
  assert.ok(codes.includes("mcp.browser_automation"));
  assert.ok(codes.includes("mcp.broad_filesystem"));
  assert.ok(codes.includes("mcp.shell_runtime"));
  assert.ok(codes.includes("mcp.secret_env"));
});
