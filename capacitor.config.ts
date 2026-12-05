import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.driversaathi.mechanic',
  appName: 'Mechanic Saathi',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      // Status-bar icon (white wrench and screwdriver) and accent colour for
      // local notifications; the drawable lives in the fullscreen-notify plugin.
      smallIcon: 'ic_stat_mechanic',
      iconColor: '#F5C518',
    },
    FirebaseAuthentication: {
      // The native plugin only brokers the Google account pick and returns
      // the credential; the Firebase JS SDK performs the actual sign-in, so
      // it stays the single source of truth for auth state (same pattern as
      // Driver Saathi's Google fix — signInWithRedirect on native loses its
      // result across the WebView boundary).
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
};

export default config;
