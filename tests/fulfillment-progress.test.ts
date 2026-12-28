import { test } from "node:test";
import assert from "node:assert/strict";
import { fulfillmentProgress, phaseInvoiceState } from "../lib/fulfillment-progress";
import { newProject } from "../lib/types";

test("all modes require only applicable stages and a completed phase stays in billing until marked invoiced", () => {
  const phase = newProject().data.phases![0];
  const { data } = phase;
  data.openings = [{ id: "frame-only", name: "307", wall: "2", doorType: "NA", group: "" }];
  for (const [mode, final] of [["Deliver", "Frames delivered"], ["Install", "Frames installed"], ["Will Call", "Frames picked up"]] as const) {
    data.milestones = { "frame-only": { "Frames produced": "2026-12-26" } };
    assert.equal(phaseInvoiceState(data, mode), "Pending fulfillment");
    data.milestones["frame-only"][final] = "2026-12-27";
    assert.equal(phaseInvoiceState(data, mode), "Ready to invoice");
    assert.deepEqual(fulfillmentProgress([phase], mode).find((row) => row.stage === final), { stage: final, count: 1, total: 1 });
    assert.ok(fulfillmentProgress([phase], mode).filter((row) => row.stage.startsWith("Doors")).every((row) => !row.total));
  }
  data.invoicedAt = "2026-12-28";
  assert.equal(phaseInvoiceState(data, "Will Call"), "Invoiced");
});
