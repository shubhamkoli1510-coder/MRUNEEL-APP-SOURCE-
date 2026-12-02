package com.mruneel.assistant;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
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

            call.resolve(new com.getcapacitor.JSObject()
                .put("keyId", KEY_ALIAS)
                .put("algorithm", "ECDSA_P256_SHA256")
                .put("publicKeySpkiBase64", Base64.encodeToString(
                    certificate.getPublicKey().getEncoded(), Base64.NO_WRAP
                )));
        } catch (Exception error) {
            call.reject("Unable to access Android Keystore device identity", error);
        }
    }

    @PluginMethod
    public void signChallenge(PluginCall call) {
        String challengeBase64 = call.getString("challengeBase64");
        if (challengeBase64 == null || challengeBase64.trim().isEmpty()) {
            call.reject("A server challenge is required");
            return;
        }

        try {
            byte[] challenge = Base64.decode(challengeBase64, Base64.DEFAULT);
            if (challenge.length < 16 || challenge.length > 1024) {
                call.reject("Challenge must decode to 16–1024 bytes");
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

            call.resolve(new com.getcapacitor.JSObject()
                .put("keyId", KEY_ALIAS)
                .put("signatureBase64", Base64.encodeToString(signature, Base64.NO_WRAP)));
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
