import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveMathOrLogic } from './localMathAndReasoning';

test('calculates 20 percent of 50 in Romanized Kolhapuri Marathi', () => {
  const result = solveMathOrLogic('50 cha 20 takke kiti?');
  assert.ok(result);
  assert.equal(result.type, 'PERCENTAGE');
  assert.equal(result.numericValue, 10);
});

test('calculates 20 percent of 50 in Devanagari Marathi', () => {
  const result = solveMathOrLogic('५० चा २० टक्के किती?');
  assert.ok(result);
  assert.equal(result.type, 'PERCENTAGE');
  assert.equal(result.numericValue, 10);
});

test('calculates percent-of phrasing in English', () => {
  const result = solveMathOrLogic('20 percent of 50');
  assert.ok(result);
  assert.equal(result.type, 'PERCENTAGE');
  assert.equal(result.numericValue, 10);
});

test('does not confuse the percentage rate with the base amount', () => {
  const result = solveMathOrLogic('200 cha 15 takke');
  assert.ok(result);
  assert.equal(result.numericValue, 30);
});

test('prefers a lower-ranked speech alternative that parses as the spoken percentage', async () => {
  const { selectBestMathTranscript } = await import('./localMathAndReasoning');
  assert.equal(
    selectBestMathTranscript(['0.050', '50 cha 20 takke kiti?']),
    '50 cha 20 takke kiti?'
  );
});

test('keeps the highest-ranked speech alternative when no candidate is deterministic math', async () => {
  const { selectBestMathTranscript } = await import('./localMathAndReasoning');
  assert.equal(
    selectBestMathTranscript(['आज हवामान कसे आहे?', 'आजचा हवामान कसा आहे']),
    'आज हवामान कसे आहे?'
  );
});

test('returns an empty transcript when the speech provider returns no candidates', async () => {
  const { selectBestMathTranscript } = await import('./localMathAndReasoning');
  assert.equal(selectBestMathTranscript(['', '  ']), '');
});
