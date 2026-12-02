import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceBridge } from './deviceBridge';

test('torch failure never reports a simulated successful state', async () => {
  const enabled = await deviceBridge.toggleTorch(true);
  assert.equal(enabled, false);
  assert.equal(deviceBridge.getTorchState(), false);
});
