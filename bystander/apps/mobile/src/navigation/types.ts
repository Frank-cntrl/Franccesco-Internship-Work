import type { NavigatorScreenParams } from '@react-navigation/native';

export type OnboardingStackParamList = {
  Onboarding_0: undefined;
  Onboarding_1: undefined;
  Onboarding_2: undefined;
  Onboarding_3: undefined;
  Onboarding_4: undefined;
  Onboarding_5: undefined;
  Onboarding_6: undefined;
  Onboarding_7: undefined;
  Onboarding_8: undefined;
  Onboarding_9: undefined;
  Onboarding_10: undefined;
  Onboarding_11: undefined;
};

export type RecordStackParamList = {
  Viewfinder: undefined;
  Recording: undefined;
  Uploading: undefined;
  Secured: undefined;
  Shared: undefined;
};

export type ContactsStackParamList = {
  Contact_0: undefined;
  Contact_1: undefined;
  Contact_2: undefined;
  Contact_3: undefined;
  Contact_4: undefined;
  Contact_5: undefined;
  Contact_6: undefined;
  Contact_7: undefined;
};

export type MainTabsParamList = {
  Record: NavigatorScreenParams<RecordStackParamList>;
  Incidents: undefined;
  Contacts: NavigatorScreenParams<ContactsStackParamList>;
  Settings: undefined;
};

export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabsParamList>;
  SecureEnclaveTest: undefined;
  CryptoTest: undefined;
  UploadTest: undefined;
  CameraTest: undefined;
  StreamingTest: undefined;
  Contacts: { pubkey?: string; suggested_label?: string } | undefined;
  SharedVideos: undefined;
  RecoveryWelcome: undefined;
  RecoveryShow: { mnemonic: string };
  RecoveryConfirm: { mnemonic: string; keychainSaved: boolean };
  RecoveryEnter: undefined;
  RecoveryVideos: { recoveryPub: string; recoveryPriv: string };
  AddContact: { pubkey: string; suggested_label?: string };
  DemoWelcome: undefined;
  DemoContactsIntro: undefined;
  DemoMain: undefined;
};
