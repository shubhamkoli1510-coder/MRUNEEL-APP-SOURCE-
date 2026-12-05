package com.mruneel.assistant;

import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeTTSPlugin.class);
        registerPlugin(NativeSpeechRecognitionPlugin.class);
        registerPlugin(LocalBrainPlugin.class);
        registerPlugin(SystemControlPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep screen on while assistant active
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Wake-word listening is controlled by the app's foreground listener.
        // Do not auto-start a second native microphone listener here.
        dispatchAuthCallback(getIntent());

    }
    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchAuthCallback(intent);
        if (intent != null && intent.getBooleanExtra("WAKE_WORD_TRIGGERED", false)) {
            try {
                getBridge().triggerJSEvent("mruneelWakeWord", "window", "{}");
            } catch (Exception ignored) {
                // The pending transcript remains in SharedPreferences for app startup to consume.
            }
        }
    }

    private void dispatchAuthCallback(android.content.Intent intent) {
        if (intent == null || intent.getData() == null) return;
        String callbackUrl = intent.getData().toString();
        if (!callbackUrl.startsWith("mruneel://auth/callback")) return;
        try {
            JSObject payload = new JSObject();
            payload.put("url", callbackUrl);
            getBridge().triggerJSEvent("mruneelAuthCallback", "window", payload.toString());
        } catch (Exception ignored) {
            // The callback can be retried by reopening the email link.
        }
    }
}
