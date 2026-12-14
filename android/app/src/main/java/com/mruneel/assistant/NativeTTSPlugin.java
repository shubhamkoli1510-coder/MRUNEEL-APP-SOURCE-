package com.mruneel.assistant;

import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;

@CapacitorPlugin(name = "NativeTTS")
public class NativeTTSPlugin extends Plugin {

    private TextToSpeech tts;
    private volatile boolean ready = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ArrayList<PluginCall> pendingSpeakCalls = new ArrayList<>();

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            mainHandler.post(() -> {
                ready = status == TextToSpeech.SUCCESS && tts != null;
                if (!ready) {
                    rejectPending("Android text-to-speech engine could not initialize");
                    return;
                }
                // TTS initialization is asynchronous. Flush any first response that arrived
                // before Android finished loading its speech engine.
                ArrayList<PluginCall> waiting = new ArrayList<>(pendingSpeakCalls);
                pendingSpeakCalls.clear();
                for (PluginCall pending : waiting) {
                    speakNow(pending);
                }
            });
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (tts == null) {
            call.reject("Android TTS engine is unavailable");
            return;
        }
        if (!ready) {
            if (pendingSpeakCalls.size() >= 8) {
                call.reject("Android TTS is still initializing; speech queue is full");
                return;
            }
            pendingSpeakCalls.add(call);
            return;
        }
        speakNow(call);
    }

    private void speakNow(PluginCall call) {
        if (tts == null || !ready) {
            call.reject("Android TTS engine is not ready");
            return;
        }

        String text = call.getString("text", "");
        String lang = call.getString("lang", "mr-IN");
        Double rateValue = call.getDouble("rate");
        Double pitchValue = call.getDouble("pitch");

        if (text == null || text.trim().isEmpty()) {
            call.resolve();
            return;
        }

        int result = tts.setLanguage(Locale.forLanguageTag(lang));
        if (!isLanguageSupported(result) && !"hi-IN".equalsIgnoreCase(lang)) {
            result = tts.setLanguage(Locale.forLanguageTag("hi-IN"));
        }
        if (!isLanguageSupported(result)) {
            result = tts.setLanguage(Locale.forLanguageTag("en-IN"));
        }
        if (!isLanguageSupported(result)) {
            result = tts.setLanguage(Locale.forLanguageTag("en-US"));
        }
        if (!isLanguageSupported(result)) {
            call.reject("No supported Android TTS voice is installed. Install a voice in Android Text-to-speech settings.");
            return;
        }

        float rate = rateValue == null ? 1.0f : rateValue.floatValue();
        float pitch = pitchValue == null ? 1.0f : pitchValue.floatValue();
        tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
        tts.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));

        String id = UUID.randomUUID().toString();
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            private void finish(Runnable action) {
                mainHandler.post(action);
            }

            @Override public void onStart(String utteranceId) {}

            @Override
            public void onDone(String utteranceId) {
                if (id.equals(utteranceId)) {
                    finish(call::resolve);
                }
            }

            @Override
            public void onError(String utteranceId) {
                if (id.equals(utteranceId)) {
                    finish(() -> call.reject("Android TTS playback failed"));
                }
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                if (id.equals(utteranceId)) {
                    finish(() -> call.reject("Speech was stopped"));
                }
            }
        });

        int speakResult = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id);
        if (speakResult == TextToSpeech.ERROR) {
            call.reject("Android TTS could not start playback");
        }
    }

    private boolean isLanguageSupported(int result) {
        return result != TextToSpeech.LANG_MISSING_DATA &&
            result != TextToSpeech.LANG_NOT_SUPPORTED;
    }

    private void rejectPending(String message) {
        ArrayList<PluginCall> waiting = new ArrayList<>(pendingSpeakCalls);
        pendingSpeakCalls.clear();
        for (PluginCall pending : waiting) {
            pending.reject(message);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) {
            tts.stop();
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        rejectPending("MRUNEEL voice engine is closing");
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ready = false;
        super.handleOnDestroy();
    }
}
