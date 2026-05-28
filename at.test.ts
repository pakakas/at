import { $ } from "bun";
import { expect, test, describe } from "bun:test";
import { decode } from "../src/pap";

describe("at tool", () => {
  test("should schedule a command", async () => {
    // Use 'now + 1s' to avoid 'past time' errors
    const { stdout } = await $`echo "echo success" | bun at/at.ts "now + 1s"`.quiet();
    const results = decode(stdout.toString().trim())[0];
    expect(results[0].time).toBeDefined();
    expect(results[0].command).toBe("echo success");
  });

  test("at tool > help payload structure", async () => {
    const { stdout } = await $`bun at/at.ts -h`.quiet();
    const blocks = decode(stdout.toString().trim());
    expect(blocks.length).toBe(5);
    const helpMap = blocks[4];
    expect(helpMap.usage).toEqual(blocks[3]);
  });
});
