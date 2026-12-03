import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfflineCommand } from './offlineEngine';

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

test('recognizes allowlisted Chrome launcher', () => {
  const result = parseOfflineCommand('open Chrome');
  assert.equal(result.type, 'OPEN_APP');
  assert.equal(result.payload?.appId, 'chrome');
});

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

test('call request opens dialer only and never places a call', () => {
  const result = parseOfflineCommand('call 9876543210');
  assert.equal(result.type, 'DIAL_NUMBER');
  assert.equal(result.payload?.phoneNumber, '9876543210');
});

test('SMS request opens a draft and never sends automatically', () => {
  const result = parseOfflineCommand('send sms to 9876543210 message Hello there');
  assert.equal(result.type, 'COMPOSE_SMS');
  assert.equal(result.payload?.phoneNumber, '9876543210');
  assert.equal(result.payload?.message, 'Hello there');
});

test('rejects short call numbers', () => {
  const result = parseOfflineCommand('call 123');
  assert.notEqual(result.type, 'DIAL_NUMBER');
});
