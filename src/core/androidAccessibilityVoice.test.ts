import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAccessibilityVoiceAction } from './androidAccessibilityVoice';

test('recognizes English and Marathi navigation commands', () => {
  assert.deepEqual(parseAccessibilityVoiceAction('go back'), { type: 'back' });
  assert.deepEqual(parseAccessibilityVoiceAction('होमला जा'), { type: 'home' });
  assert.deepEqual(parseAccessibilityVoiceAction('recent apps'), { type: 'recents' });
  assert.deepEqual(parseAccessibilityVoiceAction('सूचना दाखव'), { type: 'notifications' });
});
test('recognizes scroll, exact-label tap and settings intents', () => {
  assert.deepEqual(parseAccessibilityVoiceAction('scroll down'), { type: 'scroll', direction: 'down' });
  assert.deepEqual(parseAccessibilityVoiceAction('वर स्क्रोल'), { type: 'scroll', direction: 'up' });
  assert.deepEqual(parseAccessibilityVoiceAction('tap Settings'), { type: 'tap-label', label: 'settings' });
  assert.deepEqual(parseAccessibilityVoiceAction('accessibility settings'), { type: 'open-settings' });
});
test('does not interpret unrelated or unsafe free-form commands', () => {
  assert.equal(parseAccessibilityVoiceAction('send message to my friend'), null);
  assert.equal(parseAccessibilityVoiceAction('delete everything'), null);
  assert.equal(parseAccessibilityVoiceAction('tap'), null);\n  assert.equal(parseAccessibilityVoiceAction('tap Delete'), null);\n  assert.equal(parseAccessibilityVoiceAction('press Send'), null);
  assert.equal(parseAccessibilityVoiceAction('tap '.concat('x'.repeat(121))), null);
});
