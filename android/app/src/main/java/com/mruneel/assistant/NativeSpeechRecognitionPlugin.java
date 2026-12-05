package com.mruneel.assistant;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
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
        boolean supported = Build.VERSION.SDK_INT >= 31
                && SpeechRecognizer.isRecognitionAvailable(getContext())
                && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
        result.put("onDeviceAvailable", supported);
        result.put("apiLevel", Build.VERSION.SDK_INT);
        call.resolve(result);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31) {
            call.reject("On-device speech recognition requires Android 12 or newer");
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission is required");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())
                || !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
            call.reject("On-device speech recognition is unavailable. Install an offline language pack or recognition service.");
            return;
        }
        stopRecognizer();
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            pendingCall = call;
            String language = call.getString("language", "mr-IN");
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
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
                    if (active != null) active.reject("On-device speech recognition error: " + error);
                }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(
                            SpeechRecognizer.RESULTS_RECOGNITION);
                    PluginCall active = pendingCall;
                    pendingCall = null;
                    stopRecognizer();
                    if (active == null) return;
                    if (matches == null || matches.isEmpty() || matches.get(0).trim().isEmpty()) {
                        active.reject("No speech recognized");
                        return;
                    }
                    JSObject response = new JSObject();
                    response.put("transcript", matches.get(0).trim());
                    response.put("offline", true);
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
            if (active != null) active.reject("Could not start on-device speech recognition", error);
            else call.reject("Could not start on-device speech recognition", error);
        }
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        PluginCall active = pendingCall;
        pendingCall = null;
        stopRecognizer();
        if (active != null) active.reject("Speech recognition cancelled");
        call.resolve();
    }

    private void stopRecognizer() {
        if (recognizer != null) {
            try { recognizer.cancel(); } catch (Exception ignored) {}
            try { recognizer.destroy(); } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        PluginCall active = pendingCall;
        pendingCall = null;
        stopRecognizer();
        if (active != null) active.reject("MRUNEEL activity was destroyed");
        super.handleOnDestroy();
    }
}
