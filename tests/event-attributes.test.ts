import { describe, expect, it } from "vitest";

import { parseSvelteSfc } from "../src/parse-svelte-sfc";
import { transformSvelteSfc } from "../src/transform";

const SFC = `<script lang="ts">const name = "op.bound";</script>
<button data-track="op.literal" /><i data-track={name} /><b event="ev" />`;

describe("event attributes named by the host CLI", () => {
  it("reads only `event` when none are named (an older CLI)", () => {
    expect(parseSvelteSfc(SFC, "/p/A.svelte").templateEvents).toEqual([{ kind: "literal", value: "ev" }]);
  });

  it("reads every named attribute, literal and bound", () => {
    expect(parseSvelteSfc(SFC, "/p/A.svelte", ["event", "data-track"]).templateEvents.map((e) => [e.kind, e.value])).toEqual([
      ["literal", "op.literal"],
      ["dynamic", "name"],
      ["literal", "ev"],
    ]);
  });

  it("takes them from the transform input", async () => {
    const { modules } = await transformSvelteSfc({ path: "/p/A.svelte", source: SFC, eventAttributes: ["event", "data-track"] });
    expect(modules[0]!.content).toContain(`"op.literal"`);
  });
});
