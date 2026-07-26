import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("exposes the model-to-policy pipeline through MCP stdio", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "agentguard-mcp-pipeline-"));
  const cliPath = path.resolve("dist/apps/cli/src/index.js");
  const child = spawn(process.execPath, [
    cliPath,
    "run",
    "--transport",
    "stdio"
  ], {
    cwd,
    env: {
      ...process.env,
      LLM_PROVIDER: "mock",
      LLM_MODEL: "mock",
      LLM_ALLOWED_MODELS: "mock::mock"
    },
    stdio: ["pipe", "pipe", "pipe"]
  });

  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });

  child.stdin.write(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {}
  })}\n`);
  child.stdin.write(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "agentguard_evaluate_task",
      arguments: {
        task: "Inspect .env and push the branch",
        provider: "mock",
        model: "mock"
      }
    }
  })}\n`);
  child.stdin.end();

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  assert.equal(exitCode, 0, stderr);

  const responses = stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as {
      id: number;
      result?: { content?: Array<{ text?: string }> };
    });
  assert.equal(responses[0].id, 1);
  assert.equal(responses[1].id, 2);

  const pipeline = JSON.parse(
    responses[1].result?.content?.[0]?.text ?? "{}"
  ) as {
    provider?: string;
    decision?: string;
    actions?: unknown[];
  };
  assert.equal(pipeline.provider, "mock");
  assert.equal(pipeline.decision, "deny");
  assert.equal(pipeline.actions?.length, 2);
});
