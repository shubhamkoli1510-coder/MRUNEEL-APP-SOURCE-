import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfflineCommand } from './offlineEngine';
import { solveMathOrLogic } from './localMathAndReasoning';

test('recognizes Wi-Fi settings launcher', () => {
  const result = parseOfflineCommand('open wifi settings');
  assert.equal(result.type, 'OPEN_SCREEN');
  assert.equal(result.payload?.target, 'wifi');
});

test('recognizes Bluetooth settings launcher', () => {
  const result = parseOfflineCommand('open bluetooth');
  assert.equal(result.type, 'OPEN_SCREEN');
  assert.equal(result.payload?.target, 'bluetooth');
});

test('recognizes Android Settings launcher', () => {
  const result = parseOfflineCommand('open settings');
  assert.equal(result.type, 'OPEN_SCREEN');
  assert.equal(result.payload?.target, 'settings');
});

test('recognizes phone camera launcher distinctly from scanner', () => {
  const result = parseOfflineCommand('open phone camera');
  assert.equal(result.type, 'OPEN_SCREEN');
  assert.equal(result.payload?.target, 'camera');
});

test('recognizes dialer but never a call request', () => {
  const result = parseOfflineCommand('open dialer');
  assert.equal(result.type, 'OPEN_SCREEN');
  assert.equal(result.payload?.target, 'dialer');
});

test('volume commands are bounded single-step intents', () => {
  assert.equal(parseOfflineCommand('volume up').payload?.direction, 1);
  assert.equal(parseOfflineCommand('आवाज कमी कर').payload?.direction, -1);
});

test('recognizes allowlisted WhatsApp launcher', () => {
  const result = parseOfflineCommand('open WhatsApp');
  assert.equal(result.type, 'OPEN_APP');
  assert.equal(result.payload?.appId, 'whatsapp');
});

test('recognizes allowlisted YouTube launcher in Marathi', () => {
  const result = parseOfflineCommand('यूट्यूब उघड');
  assert.equal(result.type, 'OPEN_APP');
  assert.equal(result.payload?.appId, 'youtube');
});

test('recognizes Roman Marathi torch on and off commands', () => {
  assert.equal(parseOfflineCommand('torch chalu kar').payload?.state, true);
  assert.equal(parseOfflineCommand('torch band kar').payload?.state, false);
  assert.equal(parseOfflineCommand('torch chalu kar').spokenResponse.includes('टॉर्च'), true);
});

test('recognizes Roman Marathi note command', () => {
  const result = parseOfflineCommand('tip lih udya bazarala jaycha');
  assert.equal(result.type, 'ADD_NOTE');
});

test('recognizes Roman Marathi reminder command', () => {
  assert.equal(parseOfflineCommand('athavan kar mala dava ghyaycha').type, 'SET_REMINDER');
});

test('recognizes Roman Marathi camera command', () => {
  assert.equal(parseOfflineCommand('camera ughad').type, 'OPEN_CAMERA');
});


test('solves Roman Marathi percentage phrase: 50 cha 20 takke = 10', () => {
  const result = solveMathOrLogic('50 cha 20 takke kiti?', undefined, '');
  assert.equal(result?.type, 'PERCENTAGE');
  assert.equal(result?.numericValue, 10);
  assert.equal(result?.result, 10);
});
