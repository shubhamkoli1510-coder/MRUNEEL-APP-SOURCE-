import test from 'node:test';
import assert from 'node:assert/strict';
import { findAppKnowledge, formatAppKnowledge } from './appKnowledge';
import { parseOfflineCommand } from '../utils/offlineEngine';

test('finds WhatsApp knowledge in Marathi', () => {
  const entry = findAppKnowledge('WhatsApp मध्ये काय काय करू शकतो?');
  assert.equal(entry?.id, 'whatsapp');
  assert.match(formatAppKnowledge(entry!, 'mr-IN'), /मेसेज/);
});

test('finds Maps knowledge in English', () => {
  const entry = findAppKnowledge('What can I do in Google Maps?');
  assert.equal(entry?.id, 'maps');
  assert.match(formatAppKnowledge(entry!, 'en-US'), /route/i);
});

test('answers app usage questions locally through offline command parser', () => {
  const result = parseOfflineCommand('Gmail कसं वापरायचं?');
  assert.equal(result.type, 'GENERAL_RESPONSE');
  assert.match(result.spokenResponse, /ईमेल/);
});

test('does not mistake ordinary app name mention for a how-to request', () => {
  assert.equal(findAppKnowledge('I opened WhatsApp'), null);
});
