package com.mruneel.assistant;

import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeTTSPlugin.class);
        registerPlugin(LocalBrainPlugin.class);
        registerPlugin(NativeSpeechRecognitionPlugin.class);
        registerPlugin(NativeWakeWordPlugin.class);
        registerPlugin(AndroidSettingsPlugin.class);
        registerPlugin(AndroidDeviceActionsPlugin.class);
        registerPlugin(MruneelAccessibilityPlugin.class);
        registerPlugin(MruneelDeviceIdentityPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep screen on while assistant active
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Wake-word listening is controlled by the app's foreground listener.
        // Do not auto-start a second native microphone listener here.

    }
}
