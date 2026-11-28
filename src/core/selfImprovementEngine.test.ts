import test from "node:test";
import assert from "node:assert/strict";
import { buildSelfImprovementPlan } from "./selfImprovementEngine";

test("empty evidence yields no invented improvement plan", () => {
 const plan = buildSelfImprovementPlan([], "fixed");
 assert.equal(plan.candidates.length, 0);
 assert.equal(plan.evidenceCount, 0);
 assert.match(plan.notes[0], /No valid evidence/);
});

test("ranks evidence-backed gaps deterministically and bounds output", () => {
 const plan = buildSelfImprovementPlan([
  {kind:"test_failure",area:"reliability",summary:"Retry loop fails on timeout",frequency:4,impact:5,confidence:5},
  {kind:"user_feedback",area:"voice",summary:"Voice responses sound stiff",frequency:3,impact:4,confidence:4},
  {kind:"observed_gap",area:"memory",summary:"Memory recall misses saved preferences",frequency:3,impact:4,confidence:3},
  {kind:"metric",area:"latency",summary:"Response takes longer than expected",frequency:2,impact:3,confidence:3},
 ], "2026-01-01T00:00:00Z");
 assert.equal(plan.candidates.length,3);
 assert.equal(plan.generatedAt,"2026-01-01T00:00:00Z");
 assert.equal(plan.candidates[0].area,"reliability");
 assert.ok(plan.candidates.every(c => c.evidenceIds.length > 0 && c.acceptanceCriteria.length >= 3));
});

test("caps evidence count and does not expose source summaries without bounds", () => {
 const evidence = Array.from({length:120},(_,i)=>({kind:"observed_gap" as const,area:"ux" as const,summary:`issue ${i}`}));
 const plan = buildSelfImprovementPlan(evidence);
 assert.equal(plan.evidenceCount,100);
 assert.equal(plan.candidates.length,1);
 assert.ok(plan.notes.some(note => note.includes("capped")));
});

test("planner keeps privacy work out of autonomous coding", () => {
 const plan = buildSelfImprovementPlan([{kind:"user_feedback",area:"privacy",summary:"Review retention boundaries",impact:5,confidence:5}]);
 assert.equal(plan.candidates[0].autonomousEligible,false);
 assert.equal(plan.blockedCount,1);
});
