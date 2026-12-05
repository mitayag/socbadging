import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const compose = readFileSync(resolve(process.cwd(), "compose.production.yaml"), "utf8");

function serviceBlock(name: string): string {
  const lines = compose.split("\n");
  const start = lines.findIndex((line) => line === `  ${name}:`);
  if (start === -1) throw new Error(`Missing service ${name}`);
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^  [a-zA-Z0-9_-]+:$/.test(line)) break;
    block.push(line);
  }
  return block.join("\n");
}

describe("production compose authentication URL configuration", () => {
  it("passes the canonical APP_URL to the web service", () => {
    expect(serviceBlock("web")).toContain("APP_URL: ${APP_URL:?APP_URL is required}");
  });

  it("passes the canonical APP_URL to the notification worker", () => {
    const worker = serviceBlock("worker");
    expect(worker).toContain("NODE_ENV: production");
    expect(worker).toContain("APP_URL: ${APP_URL:?APP_URL is required}");
  });
});
