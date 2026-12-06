package com.mruneel.assistant;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

@CapacitorPlugin(name = "NativeSpeechRecognition")
public class NativeSpeechRecognitionPlugin extends Plugin {
    private SpeechRecognizer recognizer;
    private PluginCall pendingCall;

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        JSObject result = new JSObject();
        result.put("apiLevel", Build.VERSION.SDK_INT);
        result.put("microphonePermission", ContextCompat.checkSelfPermission(
                getContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        boolean serviceAvailable = Build.VERSION.SDK_INT >= 31
                && SpeechRecognizer.isRecognitionAvailable(getContext());
        boolean onDeviceAvailable = false;
        if (serviceAvailable) {
            try {
                onDeviceAvailable = SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
            } catch (RuntimeException ignored) {
                onDeviceAvailable = false;
            }
        }
        result.put("recognitionServiceAvailable", serviceAvailable);
        result.put("onDeviceAvailable", onDeviceAvailable);
        result.put("internetAvailable", hasValidatedInternet());
        call.resolve(result);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        // Capacitor plugin methods may be invoked from its bridge thread. Android requires
        // every SpeechRecognizer instance operation to run on the application's main thread.
        if (getActivity() == null) {
            call.reject("ACTIVITY_UNAVAILABLE: cannot start speech recognition without an active Android activity");
            return;
        }
        getActivity().runOnUiThread(() -> startListeningOnMainThread(call));
    }

    private void startListeningOnMainThread(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31) {
            call.reject("ANDROID_VERSION_UNSUPPORTED: on-device recognition requires Android 12 or newer");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("MICROPHONE_PERMISSION_MISSING: allow microphone access in Android app settings");
            return;
        }
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("RECOGNITION_SERVICE_MISSING: install or enable an Android speech recognition service");
                return;
            }
            // Prefer Android's normal provider when Internet is validated.
            // Force on-device recognition only when the phone is genuinely offline.
            boolean internetAvailable = hasValidatedInternet();
            if (!internetAvailable && !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                call.reject("ON_DEVICE_SERVICE_UNAVAILABLE: Internet is unavailable and no on-device speech provider exists");
                return;
            }

            stopRecognizer();
            recognizer = internetAvailable
                    ? SpeechRecognizer.createSpeechRecognizer(getContext())
                    : SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            pendingCall = call;
            String language = call.getString("language", "mr-IN");
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, !internetAvailable);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {
                    PluginCall active = pendingCall;
                    pendingCall = null;
                    stopRecognizer();
                    if (active != null) active.reject("SPEECH_ERROR_" + error + ": " + describeSpeechError(error));
                }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    PluginCall active = pendingCall;
                    pendingCall = null;
                    stopRecognizer();
                    if (active == null) return;
                    if (matches == null || matches.isEmpty() || matches.get(0).trim().isEmpty()) {
                        active.reject("NO_SPEECH_RESULT: no transcript was returned");
                        return;
                    }
                    JSObject response = new JSObject();
                    response.put("transcript", matches.get(0).trim());
                    response.put("offline", !hasValidatedInternet());
                    active.resolve(response);
                }
                @Override public void onPartialResults(Bundle partialResults) {}
                @Override public void onEvent(int eventType, Bundle params) {}
            });
            recognizer.startListening(intent);
        } catch (Exception error) {
            PluginCall active = pendingCall;
            pendingCall = null;
            stopRecognizer();
            String detail = error.getClass().getSimpleName() + ": " + String.valueOf(error.getMessage());
            if (active != null) active.reject("START_FAILED: " + detail);
            else call.reject("START_FAILED: " + detail);
        }
    }


    // Require Android's validated Internet capability, not merely a Wi-Fi/mobile icon.
    private boolean hasValidatedInternet() {
        try {
            ConnectivityManager manager = (ConnectivityManager) getContext()
                    .getSystemService(android.content.Context.CONNECTIVITY_SERVICE);
            if (manager == null) return false;
            Network active = manager.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities capabilities = manager.getNetworkCapabilities(active);
            return capabilities != null
                    && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private String describeSpeechError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "audio recording failed; check microphone access";
            case SpeechRecognizer.ERROR_CLIENT: return "recognition client error; close other microphone apps and retry";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "microphone permission is missing";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "provider reported a network requirement; offline recognition may not be available for this language";
            case SpeechRecognizer.ERROR_NO_MATCH: return "no matching speech was detected";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "speech service is busy; wait a moment and retry";
            case SpeechRecognizer.ERROR_SERVER: return "speech provider failed to process audio";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "no speech was detected before timeout";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED: return "LANGUAGE_NOT_SUPPORTED: this speech provider does not support the requested language (including offline mode)";
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: return "LANGUAGE_UNAVAILABLE: the language pack is not installed or is still downloading";
            case SpeechRecognizer.ERROR_CANNOT_CHECK_SUPPORT: return "LANGUAGE_SUPPORT_CHECK_FAILED: Android could not verify support for the requested language";
            case SpeechRecognizer.ERROR_CANNOT_LISTEN_TO_DOWNLOAD_EVENTS: return "LANGUAGE_DOWNLOAD_STATUS_UNAVAILABLE: Android could not monitor the language pack download";
            default: return "Android speech provider returned an unclassified error";
        }
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            PluginCall active = pendingCall;
            pendingCall = null;
            stopRecognizer();
            if (active != null) active.reject("SPEECH_CANCELLED: listening was cancelled");
            call.resolve();
        });
    }

    // Call only from the Android main thread.
    private void stopRecognizer() {
        if (recognizer != null) {
            try { recognizer.cancel(); } catch (Exception ignored) {}
            try { recognizer.destroy(); } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        // Activity lifecycle callbacks run on the main thread.
        PluginCall active = pendingCall;
        pendingCall = null;
        stopRecognizer();
        if (active != null) active.reject("ACTIVITY_DESTROYED: MRUNEEL activity was destroyed");
        super.handleOnDestroy();
    }
}
