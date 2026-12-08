package com.mruneel.assistant;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;

@CapacitorPlugin(name = "MruneelDeviceIdentity")
public class MruneelDeviceIdentityPlugin extends Plugin {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "mruneel.device.identity.v1";
    private static final int SERVER_CHALLENGE_BYTES = 32;

    @PluginMethod
    public void createOrGetIdentity(PluginCall call) {
        try {
            KeyStore store = loadStore();
            if (!store.containsAlias(KEY_ALIAS)) {
                KeyPairGenerator generator = KeyPairGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_EC, KEYSTORE
                );
                generator.initialize(new KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY
                )
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .setUserAuthenticationRequired(false)
                    .build());
                generator.generateKeyPair();
                store = loadStore();
            }

            Certificate certificate = store.getCertificate(KEY_ALIAS);
            if (certificate == null || certificate.getPublicKey() == null) {
                call.reject("Device identity public key is unavailable");
                return;
            }

            JSObject result = new JSObject();
            result.put("keyId", KEY_ALIAS);
            result.put("algorithm", "ECDSA_P256_SHA256");
            result.put("publicKeySpkiBase64", Base64.encodeToString(
                certificate.getPublicKey().getEncoded(), Base64.NO_WRAP
            ));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to access Android Keystore device identity", error);
        }
    }

    @PluginMethod
    public void signChallenge(PluginCall call) {
        String challengeBase64 = call.getString("challengeBase64");
        if (challengeBase64 == null || challengeBase64.isEmpty() ||
            !challengeBase64.matches("^[A-Za-z0-9+/]{43}=$")) {
            call.reject("A canonical 32-byte server challenge is required");
            return;
        }

        try {
            byte[] challenge = Base64.decode(challengeBase64, Base64.DEFAULT);
            if (challenge.length != SERVER_CHALLENGE_BYTES ||
                !Base64.encodeToString(challenge, Base64.NO_WRAP).equals(challengeBase64)) {
                call.reject("Server challenge must be exactly 32 canonical Base64 bytes");
                return;
            }

            KeyStore store = loadStore();
            if (!store.containsAlias(KEY_ALIAS)) {
                call.reject("Device identity has not been created");
                return;
            }
            PrivateKey privateKey = (PrivateKey) store.getKey(KEY_ALIAS, null);
            if (privateKey == null) {
                call.reject("Device identity private key is unavailable");
                return;
            }

            Signature signer = Signature.getInstance("SHA256withECDSA");
            signer.initSign(privateKey);
            signer.update(challenge);
            byte[] signature = signer.sign();

            JSObject result = new JSObject();
            result.put("keyId", KEY_ALIAS);
            result.put("signatureBase64", Base64.encodeToString(signature, Base64.NO_WRAP));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to sign server challenge with Android Keystore", error);
        }
    }

    private KeyStore loadStore() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }
}
