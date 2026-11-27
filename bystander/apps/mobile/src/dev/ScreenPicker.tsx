import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { useTokens } from '../theme/useTokens';
import { resetOnboarding } from '../navigation/RootNavigator';
import { useDevPicker } from './useDevPicker';

type Entry = { label: string; action: (nav: any) => void };

const ENTRIES: { group: string; items: Entry[] }[] = [
  {
    group: 'Onboarding (f0)',
    items: Array.from({ length: 12 }, (_, i) => ({
      label: `Onboarding ${i} (f0-s${i})`,
      action: async (nav) => {
        await resetOnboarding();
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Onboarding', params: { screen: `Onboarding_${i}` } }],
          }),
        );
      },
    })),
  },
  {
    group: 'Record (f1)',
    items: ['Viewfinder', 'Recording', 'Uploading', 'Secured', 'Shared'].map((name, i) => ({
      label: `${name} (f1-s${i})`,
      action: (nav) => {
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [
              {
                name: 'Main',
                state: {
                  index: 0,
                  routes: [{ name: 'Record', params: { screen: name } }],
                },
              },
            ],
          }),
        );
      },
    })),
  },
  {
    group: 'Contacts (f2)',
    items: Array.from({ length: 8 }, (_, i) => ({
      label: `Contact ${i} (f2-s${i})`,
      action: (nav) => {
        nav.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [
              {
                name: 'Main',
                state: {
                  index: 2,
                  routes: [{ name: 'Contacts', params: { screen: `Contact_${i}` } }],
                },
              },
            ],
          }),
        );
      },
    })),
  },
  {
    group: 'Dev tools',
    items: [
      {
        label: 'Secure Enclave test',
        action: (nav) => nav.dispatch(CommonActions.navigate('SecureEnclaveTest')),
      },
      {
        label: 'Crypto Core round-trip',
        action: (nav) => nav.dispatch(CommonActions.navigate('CryptoTest')),
      },
      {
        label: 'AWS round-trip',
        action: (nav) => nav.dispatch(CommonActions.navigate('UploadTest')),
      },
      {
        label: 'Camera test',
        action: (nav) => nav.dispatch(CommonActions.navigate('CameraTest')),
      },
      {
        label: 'Streaming test',
        action: (nav) => nav.dispatch(CommonActions.navigate('StreamingTest')),
      },
      {
        label: 'Contacts',
        action: (nav) => nav.dispatch(CommonActions.navigate('Contacts')),
      },
      {
        label: 'Shared with me',
        action: (nav) => nav.dispatch(CommonActions.navigate('SharedVideos')),
      },
      {
        label: 'Recover videos',
        action: (nav) => nav.dispatch(CommonActions.navigate('RecoveryEnter')),
      },
      {
        label: 'Recovery code setup',
        action: (nav) => nav.dispatch(CommonActions.navigate('RecoveryWelcome')),
      },
    ],
  },
  {
    group: 'Demo flow',
    items: [
      {
        label: '▶  Start demo flow',
        action: (nav) => nav.dispatch(CommonActions.navigate('DemoWelcome')),
      },
    ],
  },
];

export function ScreenPicker() {
  const { open, toggle, close } = useDevPicker();
  const { colors, fonts, spacing } = useTokens();
  const nav = useNavigation<any>();

  // Note: temporarily exposed in Release builds for TestFlight testing.
  // Re-add `if (!__DEV__) return null;` before any App Store submission.

  return (
    <>
      <Pressable
        onPress={toggle}
        style={[styles.fab, { backgroundColor: colors.elevated, borderColor: colors.border }]}
        hitSlop={12}
      >
        <Text style={{ color: colors.text1, fontSize: 18 }}>⚙︎</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <View
            style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text
              style={{
                color: colors.text1,
                fontFamily: fonts.display,
                fontSize: 20,
                padding: spacing[4],
              }}
            >
              Dev — Jump to screen
            </Text>
            <ScrollView>
              {ENTRIES.map((group) => (
                <View key={group.group} style={{ paddingHorizontal: spacing[4] }}>
                  <Text
                    style={{
                      color: colors.text3,
                      fontFamily: fonts.mono,
                      fontSize: 11,
                      marginTop: spacing[4],
                      marginBottom: spacing[2],
                    }}
                  >
                    {group.group}
                  </Text>
                  {group.items.map((item) => (
                    <Pressable
                      key={item.label}
                      onPress={() => {
                        close();
                        item.action(nav);
                      }}
                      style={{
                        paddingVertical: spacing[3],
                        borderBottomColor: colors.borderSubtle,
                        borderBottomWidth: 1,
                      }}
                    >
                      <Text style={{ color: colors.text1, fontFamily: fonts.body, fontSize: 14 }}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ))}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    top: 60,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '75%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
});
