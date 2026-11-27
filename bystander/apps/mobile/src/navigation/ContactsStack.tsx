import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ContactsStackParamList } from './types';

import Contact_0Screen from '../screens/contacts/Contact_0Screen';
import Contact_1Screen from '../screens/contacts/Contact_1Screen';
import Contact_2Screen from '../screens/contacts/Contact_2Screen';
import Contact_3Screen from '../screens/contacts/Contact_3Screen';
import Contact_4Screen from '../screens/contacts/Contact_4Screen';
import Contact_5Screen from '../screens/contacts/Contact_5Screen';
import Contact_6Screen from '../screens/contacts/Contact_6Screen';
import Contact_7Screen from '../screens/contacts/Contact_7Screen';

const Stack = createNativeStackNavigator<ContactsStackParamList>();

export function ContactsStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Contact_0" component={Contact_0Screen} />
      <Stack.Screen name="Contact_1" component={Contact_1Screen} />
      <Stack.Screen name="Contact_2" component={Contact_2Screen} />
      <Stack.Screen name="Contact_3" component={Contact_3Screen} />
      <Stack.Screen name="Contact_4" component={Contact_4Screen} />
      <Stack.Screen name="Contact_5" component={Contact_5Screen} />
      <Stack.Screen name="Contact_6" component={Contact_6Screen} />
      <Stack.Screen name="Contact_7" component={Contact_7Screen} />
    </Stack.Navigator>
  );
}
