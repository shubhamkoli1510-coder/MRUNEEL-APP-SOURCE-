import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  isValidDeviceIdentity,
  isValidDeviceSignature,
  isValidServerChallengeBase64,
  type DeviceChallengeSignature,
  type DeviceIdentityPublicKey,
} from './deviceIdentityPolicy';

interface MruneelDeviceIdentityPlugin {
  createOrGetIdentity(): Promise<DeviceIdentityPublicKey>;
  signChallenge(options: { challengeBase64: string }): Promise<DeviceChallengeSignature>;
}

const NativeDeviceIdentity = registerPlugin<MruneelDeviceIdentityPlugin>('MruneelDeviceIdentity');

/** Uses Android Keystore; private-key bytes never enter JavaScript. */
export const deviceIdentityBridge = {
  async createOrGetIdentity(): Promise<DeviceIdentityPublicKey> {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      throw new Error('MRUNEEL device identity is available only in the Android app.');
    }
    const identity = await NativeDeviceIdentity.createOrGetIdentity();
    if (!isValidDeviceIdentity(identity)) {
      throw new Error('Android Keystore returned an invalid device identity.');
    }
    return identity;
  },

  async signServerChallenge(challengeBase64: string): Promise<DeviceChallengeSignature> {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      throw new Error('MRUNEEL device signing is available only in the Android app.');
    }
    if (!isValidServerChallengeBase64(challengeBase64)) {
      throw new Error('Server challenge must be exactly 32 canonical Base64 bytes.');
    }
    const signature = await NativeDeviceIdentity.signChallenge({ challengeBase64 });
    if (!isValidDeviceSignature(signature)) {
      throw new Error('Android Keystore returned an invalid challenge signature.');
    }
    return signature;
  },
};
