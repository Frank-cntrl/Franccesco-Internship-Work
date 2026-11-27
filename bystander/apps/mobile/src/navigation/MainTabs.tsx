import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { MainTabsParamList } from './types';
import { RecordStack } from './RecordStack';
import { ContactsStack } from './ContactsStack';
import IncidentsListScreen from '../screens/incidents/IncidentsListScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import { useTokens } from '../theme/useTokens';
import { Camera } from '../components/icons/Camera';
import { Shield } from '../components/icons/Shield';
import { Users } from '../components/icons/Users';
import { Settings } from '../components/icons/Settings';

const Tabs = createBottomTabNavigator<MainTabsParamList>();

export function MainTabs() {
  const { colors } = useTokens();
  return (
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSubtle,
        },
        tabBarActiveTintColor: colors.text1,
        tabBarInactiveTintColor: colors.text3,
      }}
    >
      <Tabs.Screen
        name="Record"
        component={RecordStack}
        options={{ tabBarIcon: ({ color, size }) => <Camera size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="Incidents"
        component={IncidentsListScreen}
        options={{ tabBarIcon: ({ color, size }) => <Shield size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="Contacts"
        component={ContactsStack}
        options={{ tabBarIcon: ({ color, size }) => <Users size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ tabBarIcon: ({ color, size }) => <Settings size={size} color={color} /> }}
      />
    </Tabs.Navigator>
  );
}
