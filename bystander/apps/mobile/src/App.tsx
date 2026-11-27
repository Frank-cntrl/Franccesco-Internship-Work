import 'react-native-get-random-values';
import 'react-native-gesture-handler';
import React from 'react';
import { Linking, StatusBar } from 'react-native';
import {
  NavigationContainer,
  DarkTheme,
  type LinkingOptions,
} from '@react-navigation/native';
import type { RootStackParamList } from './navigation/types';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '@bystander/tokens';
import { RootNavigator } from './navigation/RootNavigator';
import { ScreenPicker } from './dev/ScreenPicker';

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.surface,
    border: colors.borderSubtle,
    text: colors.text1,
    primary: colors.rec,
  },
};

// Deep-link config. React Navigation owns URL handling here — it waits for
// the navigator to be ready before processing, which avoids the cold-start
// race we had with a manual Linking.getInitialURL() handler firing into a
// not-yet-mounted container.
//
// URL shape: bystander://add-contact?pubkey=04ab...&suggested_label=Sarah
// Query params are passed through as route.params.
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['bystander://'],
  config: {
    screens: {
      AddContact: 'add-contact',
    },
  },
  // Wrap the URL sources so we can log every deep-link event. Strip these
  // when the deep-link plumbing has been stable for a while.
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    console.log('[DeepLink] getInitialURL →', url);
    return url ?? undefined;
  },
  subscribe(listener) {
    console.log('[DeepLink] subscribe listener attached');
    const sub = Linking.addEventListener('url', ({ url }) => {
      console.log('[DeepLink] url event →', url);
      listener(url);
    });
    return () => {
      console.log('[DeepLink] subscribe listener removed');
      sub.remove();
    };
  },
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={colors.bg} translucent />
        <NavigationContainer theme={navTheme} linking={linking}>
          <RootNavigator />
          <ScreenPicker />
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
