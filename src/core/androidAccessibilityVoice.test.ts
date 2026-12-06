import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAccessibilityVoiceAction, accessibilityActionSucceeded } from './androidAccessibilityVoice';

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
test('rejects common dangerous actions and confirmation/permission labels', () => {
  for (const command of [
    'send message to my friend', 'delete everything', 'tap Delete', 'press Send',
    'tap Allow', 'tap Accept', 'tap Confirm', 'tap OK', 'tap Yes', 'tap Continue',
    'tap Install', 'tap Save', 'tap Pay now', 'tap Grant permission',
    'tap परवानगी द्या', 'tap मान्य करा', 'tap होय', 'tap पुढे',
    'tap खरेदी करा', 'tap हटवा', 'tap जतन करा'
  ]) assert.equal(parseAccessibilityVoiceAction(command), null, command);
});
test('rejects Marathi toggles and high-impact account or device actions', () => {
  for (const command of [
    'tap चालू करा', 'tap बंद करा', 'tap सुरू करा', 'tap थांबवा',
    'tap पाठवा', 'tap कॉल करा', 'tap खाते हटवा', 'tap पैसे पाठवा',
    'tap सदस्यता रद्द करा', 'tap मंजूर करा', 'tap Switch off',
    'tap Turn on', 'tap Subscribe', 'tap Unsubscribe', 'tap Authorize'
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
