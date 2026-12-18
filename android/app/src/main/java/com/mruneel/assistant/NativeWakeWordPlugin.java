package com.mruneel.assistant;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;
import org.json.JSONArray;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;

@CapacitorPlugin(
    name = "NativeWakeWord",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class NativeWakeWordPlugin extends Plugin {
    private static final String ACTION_WAKE_WORD = "com.mruneel.assistant.WAKE_WORD_DETECTED";
    private boolean receiverRegistered = false;
    private SpeechRecognizer commandRecognizer;
    private final android.os.Handler mainHandler = new android.os.Handler(android.os.Looper.getMainLooper());

    private final android.content.BroadcastReceiver wakeReceiver = new android.content.BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !ACTION_WAKE_WORD.equals(intent.getAction())) return;
            JSObject payload = new JSObject();
            payload.put("transcript", intent.getStringExtra("transcript") == null
                ? "" : intent.getStringExtra("transcript"));
            notifyListeners("wakeWordDetected", payload);
        }
    };

    @Override
    public void load() {
        super.load();
        IntentFilter filter = new IntentFilter(ACTION_WAKE_WORD);
        ContextCompat.registerReceiver(
            getContext(),
            wakeReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
        receiverRegistered = true;
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "startWithMicrophonePermission");
            return;
        }
        startService(call);
    }

    @PermissionCallback
    private void startWithMicrophonePermission(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission is required for wake-word listening.");
            return;
        }
        startService(call);
    }

    private void startService(PluginCall call) {
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("No Android speech recognition provider is available on this device.");
                return;
            }
            Intent serviceIntent = new Intent(getContext(), com.mruneel.assistant.service.WakeWordForegroundService.class);
            ContextCompat.startForegroundService(getContext(), serviceIntent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Unable to start native wake-word service: " + error.getMessage());
        }
    }

    @PluginMethod
    public void listenForCommand(PluginCall call) {
        // Capacitor plugin methods may execute off the Android UI thread.
        // SpeechRecognizer creation and every lifecycle call must run on the main thread.
        mainHandler.post(() -> listenForCommandOnMain(call));
    }

    private static final String[] COMMAND_LANGUAGES = {"mr-IN", "hi-IN", "en-IN", "en-US"};
    private int commandLanguageIndex = 0;
    private int commandServerRetries = 0;
    private int commandBusyRetries = 0;
    private int commandSessionId = 0;
    private boolean commandOnDevice = false;
    private boolean commandSystemFallbackAttempted = false;

    private void listenForCommandOnMain(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission is required for voice commands.");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("No Android speech recognition provider is available.");
            return;
        }
        String requestedLanguage = call.getString("language", "mr-IN");
        commandLanguageIndex = 0;
        for (int i = 0; i < COMMAND_LANGUAGES.length; i++) {
            if (COMMAND_LANGUAGES[i].equalsIgnoreCase(requestedLanguage)) {
                commandLanguageIndex = i;
                break;
            }
        }
        commandServerRetries = 0;
        commandBusyRetries = 0;
        commandSystemFallbackAttempted = false;
        final int sessionId = ++commandSessionId;
        // Prefer Android's system provider online for stronger multilingual decoding.
        // If language support or network fails, retry once with on-device recognition.
        commandOnDevice = false;
        try {
            stopCommandRecognizer();
            startCommandAttempt(sessionId);
            JSObject result = new JSObject();
            result.put("mode", commandOnDevice ? "on-device" : "system-provider");
            result.put("language", COMMAND_LANGUAGES[commandLanguageIndex]);
            call.resolve(result);
        } catch (Exception error) {
            stopCommandRecognizer();
            call.reject("Could not start Android voice command recognition: " + error.getMessage());
        }
    }

    private void startCommandAttempt(final int sessionId) {
        if (sessionId != commandSessionId) return;
        stopCommandRecognizer();
        final String language = COMMAND_LANGUAGES[commandLanguageIndex];
        commandRecognizer = commandOnDevice
            ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext())
            : SpeechRecognizer.createSpeechRecognizer(getContext());
        commandRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) {}
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onError(int error) {
                if (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                    error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) {
                    if (commandLanguageIndex < COMMAND_LANGUAGES.length - 1) {
                        commandLanguageIndex++;
                        commandServerRetries = 0;
                        commandBusyRetries = 0;
                        mainHandler.postDelayed(() -> { if (sessionId == commandSessionId) startCommandAttempt(sessionId); }, 350);
                        return;
                    } else if (!commandOnDevice && !commandSystemFallbackAttempted &&
                        Build.VERSION.SDK_INT >= 31 &&
                        SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                        // The system provider has no compatible language pack; try on-device once.
                        commandOnDevice = true;
                        commandSystemFallbackAttempted = true;
                        commandLanguageIndex = 0;
                        commandServerRetries = 0;
                        commandBusyRetries = 0;
                        mainHandler.postDelayed(() -> { if (sessionId == commandSessionId) startCommandAttempt(sessionId); }, 500);
                        return;
                    }
                } else if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY &&
                    commandBusyRetries < 2) {
                    commandBusyRetries++;
                    long delay = commandBusyRetries == 1 ? 900L : 1800L;
                    // Let Android release the previous recognizer session before recreating it.
                    stopCommandRecognizer();
                    mainHandler.postDelayed(() -> { if (sessionId == commandSessionId) startCommandAttempt(sessionId); }, delay);
                    return;
                } else if ((error == SpeechRecognizer.ERROR_NETWORK ||
                    error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ||
                    error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED) &&
                    !commandOnDevice && !commandSystemFallbackAttempted &&
                    Build.VERSION.SDK_INT >= 31 &&
                    SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                    // Network failures must switch to Android's on-device recognizer.
                    // The previous implementation accidentally recreated the system
                    // recognizer here, causing repeated network errors when offline.
                    commandOnDevice = true;
                    commandSystemFallbackAttempted = true;
                    commandLanguageIndex = 0;
                    commandServerRetries = 0;
                    commandBusyRetries = 0;
                    stopCommandRecognizer();
                    mainHandler.postDelayed(() -> {
                        if (sessionId == commandSessionId) startCommandAttempt(sessionId);
                    }, 500L);
                    return;
                } else if (error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED &&
                    commandServerRetries < 2) {
                    commandServerRetries++;
                    long delay = commandServerRetries == 1 ? 1200L : 3000L;
                    mainHandler.postDelayed(() -> { if (sessionId == commandSessionId) startCommandAttempt(sessionId); }, delay);
                    return;
                }
                JSObject payload = new JSObject();
                payload.put("message", speechErrorMessage(error));
                payload.put("code", error);
                payload.put("language", language);
                notifyListeners("commandError", payload);
                notifyListeners("commandEnd", new JSObject());
                stopCommandRecognizer();
            }
            @Override public void onResults(Bundle results) {
                ArrayList<String> matches = results == null ? null :
                    results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    JSObject payload = new JSObject();
                    payload.put("transcript", matches.get(0));
                    payload.put("transcripts", new JSONArray(matches));
                    payload.put("isFinal", true);
                    payload.put("language", language);
                    notifyListeners("commandResult", payload);
                } else {
                    stopCommandRecognizer();
                    notifyListeners("commandEnd", new JSObject());
                }
            }
            @Override public void onPartialResults(Bundle results) {
                ArrayList<String> matches = results == null ? null :
                    results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    JSObject payload = new JSObject();
                    payload.put("transcript", matches.get(0));
                    payload.put("transcripts", new JSONArray(matches));
                    payload.put("isFinal", false);
                    payload.put("language", language);
                    notifyListeners("commandResult", payload);
                }
            }
            @Override public void onEvent(int eventType, Bundle params) {}
        });
        Intent recognitionIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());

        // Android 14+ providers can detect language changes during a single utterance.
        // This helps Marathi/Hindi/English code-switching instead of forcing Marathi-only
        // decoding for the entire command. Older providers safely ignore these extras.
        if (Build.VERSION.SDK_INT >= 34) {
            ArrayList<String> allowedLanguages = new ArrayList<>();
            allowedLanguages.add("mr-IN");
            allowedLanguages.add("hi-IN");
            allowedLanguages.add("en-IN");
            allowedLanguages.add("en-US");
            recognitionIntent.putExtra("android.speech.extra.ENABLE_LANGUAGE_DETECTION", true);
            recognitionIntent.putStringArrayListExtra(
                "android.speech.extra.LANGUAGE_DETECTION_ALLOWED_LANGUAGES",
                allowedLanguages
            );
        }

        // Give the recognizer a little more time to capture a natural spoken phrase.
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1500L);
        recognitionIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2600L);
        commandRecognizer.startListening(recognitionIntent);
    }

    @PluginMethod
    public void stopCommandListening(PluginCall call) {
        mainHandler.post(() -> {
            commandSessionId++;
            stopCommandRecognizer();
            call.resolve();
        });
    }

    private void stopCommandRecognizer() {
        if (commandRecognizer != null) {
            try { commandRecognizer.cancel(); } catch (Exception ignored) { }
            try { commandRecognizer.destroy(); } catch (Exception ignored) { }
            commandRecognizer = null;
        }
    }

    private String speechErrorMessage(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "Audio capture failed.";
            case SpeechRecognizer.ERROR_CLIENT: return "Voice recognition was interrupted.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "Voice recognition is already active. Releasing the previous session and retrying.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "Microphone permission is missing.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "System speech provider needs a network connection.";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "आवाज स्पष्ट ऐकू आला नाही. फोनजवळून थोडं हळू आणि सलग बोला; पुन्हा core टॅप करून प्रयत्न करा. (No clear speech detected.)";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: return "या फोनच्या speech provider मध्ये Marathi/Hindi language pack उपलब्ध नाही. Google app मध्ये Speech Services by Google चे Marathi आणि Hindi offline भाषापॅक तपासा; English (India) fallback देखील प्रयत्न केला आहे.";
            default: return "Android speech recognition failed (code " + error + ").";
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            Intent serviceIntent = new Intent(getContext(), com.mruneel.assistant.service.WakeWordForegroundService.class);
            getContext().stopService(serviceIntent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Unable to stop native wake-word service: " + error.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            commandSessionId++;
            stopCommandRecognizer();
        });
        if (receiverRegistered) {
            try {
                getContext().unregisterReceiver(wakeReceiver);
            } catch (Exception ignored) { }
            receiverRegistered = false;
        }
        super.handleOnDestroy();
    }
}
