import type { ExpoConfig } from 'expo/config';

// L'ID del progetto Expo arriva dall'ambiente (variabile EAS_PROJECT_ID): non è un segreto,
// ma così il repository non resta legato a un account.
const projectId = process.env.EAS_PROJECT_ID;

const config: ExpoConfig = {
  name: 'Gian AI',
  slug: 'gian-ai',
  owner: process.env.EXPO_OWNER || undefined,
  version: '0.1.0',
  scheme: 'gianai',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  backgroundColor: '#000000',
  icon: './assets/icona.png',
  ios: {
    bundleIdentifier: 'com.gianpaolobol.gianai',
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: 'com.gianpaolobol.gianai',
    adaptiveIcon: { foregroundImage: './assets/icona-adattiva.png', backgroundColor: '#000000' },
  },
  web: { bundler: 'metro', output: 'static', favicon: './assets/favicon.png' },
  plugins: [
    // Pagine statiche più API sul server: la chat non ha bisogno di rendering lato server.
    ['expo-router', { apiRoutes: true, ...(process.env.EXPO_PUBLIC_API_URL ? { origin: process.env.EXPO_PUBLIC_API_URL } : {}) }],
    ['expo-splash-screen', { backgroundColor: '#000000', image: './assets/icona-adattiva.png', imageWidth: 220 }],
    ['expo-audio', { microphonePermission: 'Gian AI usa il microfono solo mentre registri una domanda a voce.' }],
    'expo-font',
  ],
  experiments: { typedRoutes: true },
  extra: projectId ? { eas: { projectId } } : {},
};

export default config;
