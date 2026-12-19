import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.habittracker.app',
  appName: 'Habit Tracker',
  webDir: 'dist',
  android: { allowMixedContent: false },
  plugins: { LocalNotifications: { iconColor: '#2f7a4f' } },
};

export default config;
