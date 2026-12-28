import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const APP_NAME = 'webOS Dev';
export const APP_VERSION = Constants.expoConfig?.version || '1.0.0';
export const APP_BUILD = String((Platform.OS === 'android' ? Constants.expoConfig?.android?.versionCode : Constants.expoConfig?.ios?.buildNumber) || '1');
export const REPO = 'za7ef/webos-dev';
export const DEV_URL = 'https://github.com/za7ef';
