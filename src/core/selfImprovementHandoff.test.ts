import test from "node:test";
import assert from "node:assert/strict";
import { prepareAutonomousImprovement } from "./selfImprovementHandoff";

test("starts one safe coding-loop task from evidence-backed planner output", () => {
 const handoff = prepareAutonomousImprovement([
  {kind:"test_failure",area:"reliability",summary:"Retry logic fails after timeout",frequency:3,impact:5,confidence:5},
  {kind:"user_feedback",area:"voice",summary:"Responses feel too formal",frequency:2,impact:3,confidence:4},
 ], "2026-11-29T00:00:00Z");
 assert.ok(handoff.selected);
 assert.equal(handoff.loopState.stage,"planning");
 assert.equal(handoff.loopState.autonomousMode,true);
 assert.equal(handoff.loopState.approvalRequired,false);
 assert.match(handoff.reason,/No code has been generated/);
});

test("no evidence produces no autonomous task", () => {
 const handoff=prepareAutonomousImprovement([]);
 assert.equal(handoff.selected,null);
 assert.equal(handoff.loopState.stage,"idle");
 assert.match(handoff.reason,/No evidence-backed/);
});

test("privacy or risky planner candidates cannot be handed to autonomous loop", () => {
 const handoff=prepareAutonomousImprovement([
  {kind:"user_feedback",area:"privacy",summary:"Review data retention and privacy controls",impact:5,confidence:5}
 ]);
 assert.equal(handoff.selected,null);
 assert.equal(handoff.loopState.stage,"idle");
 assert.match(handoff.reason,/No candidate passed/);
});
