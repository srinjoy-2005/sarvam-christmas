import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'margin_session_token';
const EMAIL_KEY = 'margin_session_email';

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota/privacy mode errors on web
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors on web
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function getSessionToken(): Promise<string | null> {
  return getItem(SESSION_KEY);
}

export async function setSessionToken(token: string): Promise<void> {
  await setItem(SESSION_KEY, token);
}

export async function getSessionEmail(): Promise<string | null> {
  return getItem(EMAIL_KEY);
}

export async function setSessionEmail(email: string): Promise<void> {
  await setItem(EMAIL_KEY, email);
}

export async function clearSessionToken(): Promise<void> {
  await Promise.all([deleteItem(SESSION_KEY), deleteItem(EMAIL_KEY)]);
}
