import test from "node:test";
import assert from "node:assert/strict";
import { applyProposalDiffToSnapshot } from "./proposalPatchApply";

const source = [{path:"src/core/example.ts",content:"one\ntwo\nthree\n"}];
const proposal = (diff:string) => ({ unifiedDiff:diff, filesToChange:["src/core/example.ts"] });

test("applies a valid exact-context patch only to a returned snapshot",()=>{
 const r=applyProposalDiffToSnapshot(proposal("--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three"),source);
 assert.equal(r.ok,true); assert.deepEqual(r.changedPaths,["src/core/example.ts"]);
 assert.equal(r.files[0].content,"one\nTWO\nthree\n"); assert.equal(source[0].content,"one\ntwo\nthree\n");
});
test("rejects mismatched context and removed-line content",()=>{
 const r=applyProposalDiffToSnapshot(proposal("--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1,2 +1,2 @@\n wrong\n-two\n+TWO"),source);
 assert.equal(r.ok,false); assert.match(r.errors.join(" "),/context/);
});
test("rejects out-of-range or overlapping hunks",()=>{
 const r=applyProposalDiffToSnapshot(proposal("--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -8,1 +8,1 @@\n-three\n+THREE"),source);
 assert.equal(r.ok,false);
});
test("rejects path mismatch and unapproved file",()=>{
 const r=applyProposalDiffToSnapshot({unifiedDiff:"--- a/src/core/example.ts\n+++ b/src/core/other.ts\n@@ -1 +1 @@\n-one\n+ONE",filesToChange:["src/core/example.ts"]},source);
 assert.equal(r.ok,false);
});
test("rejects malformed hunk counts",()=>{
 const r=applyProposalDiffToSnapshot(proposal("--- a/src/core/example.ts\n+++ b/src/core/example.ts\n@@ -1,2 +1,2 @@\n one\n-two\n+TWO"),source);
 assert.equal(r.ok,false);
});
