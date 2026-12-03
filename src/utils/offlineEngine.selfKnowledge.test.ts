import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfflineCommand } from './offlineEngine';

test('answers full self-profile questions locally in Marathi', () => {
  const result = parseOfflineCommand('तुझ्याबद्दल चे पूर्ण माहिती दे', 'mr-IN');
  assert.equal(result.type, 'GENERAL_RESPONSE');
  assert.match(result.spokenResponse, /MRUNEEL/);
  assert.match(result.spokenResponse, /Gemini/);
  assert.match(result.spokenResponse, /सेटिंग्ज/);
  assert.match(result.spokenResponse, /मर्यादा/);
});

test('answers settings questions locally in Marathi', () => {
  const result = parseOfflineCommand('तुझ्यात कोणते कोणते सेटिंग्स आहेत', 'mr-IN');
  assert.equal(result.type, 'GENERAL_RESPONSE');
  assert.match(result.spokenResponse, /PIN/);
  assert.match(result.spokenResponse, /offline-first/);
});

test('answers capability questions locally in Marathi', () => {
  const result = parseOfflineCommand('तू काय काय करू शकतोस', 'mr-IN');
  assert.equal(result.type, 'GENERAL_RESPONSE');
  assert.match(result.spokenResponse, /गणित/);
});
