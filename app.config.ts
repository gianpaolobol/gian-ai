import type { ExpoConfig } from 'expo/config';

// Identificativo pubblico del progetto Expo: non è un segreto.
const projectId = '8b6ca872-4917-4e03-844c-be890b2f2178';

const config: ExpoConfig = {
  name: 'Gian AI',
  slug: 'gian-ai',
  owner: 'gianpaolobol',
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
    ['expo-audio', { enableBackgroundRecording: process.env.EXPO_PUBLIC_DETTATURA_SFONDO === 'accesa', microphonePermission: 'Gian AI usa il microfono solo quando avvii la registrazione. Se lo scegli, prosegue a schermo bloccato per massimo dieci minuti.' }],
    'expo-font',
  ],
  experiments: { typedRoutes: true },
  extra: { eas: { projectId } },
};

export default config;
