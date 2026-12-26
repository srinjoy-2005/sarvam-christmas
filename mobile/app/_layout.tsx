import '../global.css';

import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import {
  Fraunces_400Regular,
  Fraunces_400Regular_Italic,
  Fraunces_500Medium,
  Fraunces_500Medium_Italic,
} from '@expo-google-fonts/fraunces';
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MarginStoreProvider } from '../lib/store';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Fraunces_400Regular,
    Fraunces_400Regular_Italic,
    Fraunces_500Medium,
    Fraunces_500Medium_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  const stack = (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#FAF4EB' },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen
        name="select-book"
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen
        name="capture"
        options={{ animation: 'slide_from_bottom' }}
      />
      <Stack.Screen
        name="recap-sheet"
        options={{
          presentation: 'transparentModal',
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen name="stage/[bookId]" />
      <Stack.Screen name="draft/[bookId]" />
      <Stack.Screen name="shelf" />
      <Stack.Screen name="profile" />
    </Stack>
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <MarginStoreProvider>
          <StatusBar style="dark" />
          {Platform.OS === 'web' ? (
            <View
              style={{
                flex: 1,
                backgroundColor: '#EFE8DC',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  flex: 1,
                  width: '100%',
                  maxWidth: 440,
                  backgroundColor: '#FAF4EB',
                  borderLeftWidth: 1,
                  borderRightWidth: 1,
                  borderColor: '#DFD9D0',
                  overflow: 'hidden',
                  shadowColor: '#172726',
                  shadowOpacity: 0.08,
                  shadowRadius: 24,
                  shadowOffset: { width: 0, height: 8 },
                }}
              >
                {stack}
              </View>
            </View>
          ) : (
            stack
          )}
        </MarginStoreProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
