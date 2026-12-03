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
  assert.match(formatAppKnowledge(entry!, 'en-US'), /मार्ग/);
});

test('answers app usage questions locally through offline command parser', () => {
  const result = parseOfflineCommand('Gmail कसं वापरायचं?');
  assert.equal(result.type, 'GENERAL_RESPONSE');
  assert.match(result.spokenResponse, /ईमेल/);
});

test('does not mistake ordinary app name mention for a how-to request', () => {
  assert.equal(findAppKnowledge('I opened WhatsApp'), null);
});

test('provides honest generic guidance for an app outside the built-in catalog', () => {
  const entry = findAppKnowledge('PhonePe app कसं वापरायचं?');
  assert.equal(entry?.id, 'phonepe');
  assert.match(formatAppKnowledge(entry!, 'mr-IN'), /स्थानिक ज्ञानसंचात नाही/);
  assert.match(entry!.safety, /पेमेंट/);
});

test('covers Indian payment and shopping apps without authorizing transactions', () => {
  const phonepe = findAppKnowledge('PhonePe kasa vapraycha?');
  const amazon = findAppKnowledge('Amazon app how to use');
  assert.equal(phonepe?.id, 'phonepe');
  assert.match(phonepe!.safety, /UPI PIN/);
  assert.equal(amazon?.id, 'amazon');
});

test('covers common transport and meeting apps', () => {
  assert.equal(findAppKnowledge('How to use IRCTC?')?.id, 'irctc');
  assert.equal(findAppKnowledge('Zoom app kasa use karaycha')?.id, 'zoom');
});

test('unknown Roman Marathi app questions get honest generic guidance', () => {
  const entry = findAppKnowledge('MyNewApp kasa vapraycha?');
  assert.equal(entry?.id, 'mynewapp');
  assert.match(entry!.purpose, /विशिष्ट माहिती अजून स्थानिक ज्ञानसंचात नाही/);
});
