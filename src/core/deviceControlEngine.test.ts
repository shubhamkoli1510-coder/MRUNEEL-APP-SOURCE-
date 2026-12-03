import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeviceControlIntent } from './deviceControlEngine';

test('parses Android system settings commands', () => {
  assert.deepEqual(parseDeviceControlIntent('open wifi settings'), { type: 'open-screen', target: 'wifi' });
  assert.deepEqual(parseDeviceControlIntent('brightness settings उघड'), { type: 'open-screen', target: 'display' });
  assert.deepEqual(parseDeviceControlIntent('developer options उघड'), { type: 'developer-options' });
});

test('parses volume and installed app launch commands', () => {
  assert.deepEqual(parseDeviceControlIntent('volume up'), { type: 'volume', direction: 1 });
  assert.deepEqual(parseDeviceControlIntent('आवाज कमी कर'), { type: 'volume', direction: -1 });
  assert.deepEqual(parseDeviceControlIntent('open app WhatsApp'), { type: 'open-app', appName: 'whatsapp' });
});

test('does not interpret ordinary questions as device actions', () => {
  assert.equal(parseDeviceControlIntent('why is my battery draining?'), null);
  assert.equal(parseDeviceControlIntent('tell me about developer options'), null);
});
