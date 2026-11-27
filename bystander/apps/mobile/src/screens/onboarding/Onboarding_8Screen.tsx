import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

function IMessageIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Path d="M12 3C6.5 3 2 6.6 2 11c0 2.5 1.4 4.7 3.5 6.2-.2 1.4-.8 2.6-1.5 3.3.7 0 2.2-.3 3.8-1.4.8.2 1.5.3 2.2.3 5.5 0 10-3.1 10-7S17.5 3 12 3Z" fill="#34C759" />
    </Svg>
  );
}

function WhatsAppIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} fill="#25D366" />
      <Path d="M8 14.5l1-3.5 3 1.5 2.5-3" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function EmailIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={5} width={18} height={14} rx={2} fill="#5E5CE6" />
      <Path d="M3 7l9 5 9-5" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

function MoreIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Circle cx={6} cy={12} r={1.5} fill={colors.text2} />
      <Circle cx={12} cy={12} r={1.5} fill={colors.text2} />
      <Circle cx={18} cy={12} r={1.5} fill={colors.text2} />
    </Svg>
  );
}

const APPS: { name: string; icon: React.ReactNode }[] = [
  { name: 'iMessage', icon: <IMessageIcon /> },
  { name: 'WhatsApp', icon: <WhatsAppIcon /> },
  { name: 'Email', icon: <EmailIcon /> },
  { name: 'More', icon: <MoreIcon /> },
];

export default function Onboarding_8Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Send Invite to Sarah"
      body="How do you want to send it?"
      primaryLabel="Continue"
      onPrimary={() => nav.navigate('Onboarding_9')}
    >
      <View style={styles.apps}>
        {APPS.map((app) => (
          <View key={app.name} style={styles.appItem}>
            <View style={styles.appIcon}>{app.icon}</View>
            <Text style={styles.appLabel}>{app.name}</Text>
          </View>
        ))}
      </View>
      <View style={styles.copyRow}>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
          <Rect x={8} y={3} width={11} height={14} rx={2} stroke={colors.text2} strokeWidth={1.75} />
          <Path d="M5 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v0" stroke={colors.text2} strokeWidth={1.75} />
        </Svg>
        <View style={{ flex: 1 }}>
          <Text style={styles.copyTitle}>Copy invite link</Text>
          <Text style={styles.copySub}>Paste it anywhere</Text>
        </View>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  apps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing[5],
    paddingHorizontal: spacing[2],
  },
  appItem: { alignItems: 'center', gap: spacing[2] },
  appIcon: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appLabel: { color: colors.text2, fontFamily: fonts.body, fontSize: 11 },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[3],
    backgroundColor: colors.elevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: spacing[5],
  },
  copyIcon: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  copyTitle: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  copySub: {
    color: colors.text3,
    fontFamily: fonts.body,
    fontSize: 11,
    marginTop: 2,
  },
});
