import React from 'react';
import { Text } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { colors, fonts } from '@bystander/tokens';
import DemoSettingsScreen from './DemoSettingsScreen';
import CameraTestScreen from '../dev/CameraTestScreen';
import ContactsScreen from '../dev/ContactsScreen';
import SharedVideosScreen from '../dev/SharedVideosScreen';

type DemoTabsParamList = {
  DemoSettings: undefined;
  DemoRecord: undefined;
  DemoContacts: undefined;
  DemoSharedVideos: undefined;
};

const Tab = createBottomTabNavigator<DemoTabsParamList>();

const tabIcon = (label: string) => ({ focused }: { focused: boolean }) => (
  <Text
    style={{
      color: focused ? '#0A84FF' : colors.text3,
      fontFamily: fonts.mono,
      fontSize: 10,
      letterSpacing: 0.5,
    }}
  >
    {label}
  </Text>
);

export default function DemoMainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSubtle,
        },
      }}
    >
      <Tab.Screen
        name="DemoSettings"
        component={DemoSettingsScreen}
        options={{ tabBarIcon: tabIcon('SETTINGS') }}
      />
      <Tab.Screen
        name="DemoRecord"
        component={CameraTestScreen}
        options={{ tabBarIcon: tabIcon('RECORD') }}
      />
      <Tab.Screen
        name="DemoContacts"
        component={ContactsScreen}
        options={{ tabBarIcon: tabIcon('CONTACTS') }}
      />
      <Tab.Screen
        name="DemoSharedVideos"
        component={SharedVideosScreen}
        options={{ tabBarIcon: tabIcon('SHARED') }}
      />
    </Tab.Navigator>
  );
}
