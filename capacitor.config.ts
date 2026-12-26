import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Keep the existing application ID so this branded update can upgrade the installed app.
  appId: 'com.mruneel.assistant.bluejarvis',
  appName: 'JARVIS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#030303',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#030303',
    },
  },
};

export default config;
