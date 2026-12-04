import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAccessibilityVoiceAction, accessibilityActionSucceeded } from './androidAccessibilityVoice';

test('recognizes English and Marathi navigation commands', () => {
  assert.deepEqual(parseAccessibilityVoiceAction('go back'), { type: 'back' });
  assert.deepEqual(parseAccessibilityVoiceAction('होमला जा'), { type: 'home' });
  assert.deepEqual(parseAccessibilityVoiceAction('recent apps'), { type: 'recents' });
  assert.deepEqual(parseAccessibilityVoiceAction('सूचना दाखव'), { type: 'notifications' });
  assert.deepEqual(parseAccessibilityVoiceAction('quick settings उघड'), { type: 'quick-settings' });
});
test('recognizes screen inspection, safe taps, and scroll gestures', () => {
  assert.deepEqual(parseAccessibilityVoiceAction('accessibility settings'), { type: 'open-settings' });
  assert.deepEqual(parseAccessibilityVoiceAction('read screen'), { type: 'inspect-screen' });
  assert.deepEqual(parseAccessibilityVoiceAction('screen var kay ahe'), { type: 'inspect-screen' });
  assert.deepEqual(parseAccessibilityVoiceAction('scroll down'), { type: 'scroll', direction: 'forward' });
  assert.deepEqual(parseAccessibilityVoiceAction('वर स्क्रोल'), { type: 'scroll', direction: 'backward' });
  assert.deepEqual(parseAccessibilityVoiceAction('khali scroll'), { type: 'scroll', direction: 'forward' });
  assert.deepEqual(parseAccessibilityVoiceAction('tap Settings'), { type: 'tap-label', label: 'settings' });
  assert.deepEqual(parseAccessibilityVoiceAction('click Profile'), { type: 'tap-label', label: 'profile' });
  assert.deepEqual(parseAccessibilityVoiceAction('tap kar settings'), { type: 'tap-label', label: 'settings' });
});
test('rejects common dangerous actions and confirmation/permission labels', () => {
  for (const command of [
    'send message to my friend', 'delete everything', 'tap Delete', 'press Send',
    'tap Allow', 'tap Accept', 'tap Confirm', 'tap OK', 'tap Yes', 'tap Continue',
    'tap Install', 'tap Save', 'tap Pay now', 'tap Grant permission',
    'tap परवानगी द्या', 'tap मान्य करा', 'tap होय', 'tap पुढे',
    'tap खरेदी करा', 'tap हटवा', 'tap जतन करा'
  ]) assert.equal(parseAccessibilityVoiceAction(command), null, command);
});
test('rejects malformed or overly long tap requests', () => {
  assert.equal(parseAccessibilityVoiceAction('tap'), null);
  assert.equal(parseAccessibilityVoiceAction('tap '.concat('x'.repeat(121))), null);
  assert.equal(parseAccessibilityVoiceAction('press   '), null);
});

test('action success messages are only returned for confirmed native success', () => {
  assert.match(accessibilityActionSucceeded(true, 'Back केलं.'), /Back केलं/);
  assert.match(accessibilityActionSucceeded(false, 'Back केलं.'), /पुष्टी दिली नाही/);
});
