import test from 'node:test';
import assert from 'node:assert/strict';
import { getCapabilityAnswer, parseCapabilityQuestion } from './capabilityEngine';

test('recognizes capability questions in Marathi and English', () => {
  assert.equal(parseCapabilityQuestion('तुझ्याकडे कोणती कोणती सेटिंग्स आहेत'), 'settings');
  assert.equal(parseCapabilityQuestion('तू काय करू शकतोस'), 'capabilities');
  assert.equal(parseCapabilityQuestion('तू स्वतःचं कोडिंग करू शकतोस का'), 'coding');
  assert.equal(parseCapabilityQuestion('what can you do?'), 'capabilities');
  assert.equal(parseCapabilityQuestion('Can you write your own code?'), 'coding');
});

test('does not classify unrelated questions', () => {
  assert.equal(parseCapabilityQuestion('आज हवामान कसं आहे'), null);
});

test('answers disclose current capability limits', () => {
  assert.match(getCapabilityAnswer('capabilities'), /पूर्ण Android OS नियंत्रण/);
  assert.match(getCapabilityAnswer('coding'), /पूर्ण स्वयंचलित नाही/);
});
