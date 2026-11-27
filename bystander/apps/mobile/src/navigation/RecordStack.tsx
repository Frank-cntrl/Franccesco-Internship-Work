import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RecordStackParamList } from './types';

import ViewfinderScreen from '../screens/record/ViewfinderScreen';
import RecordingScreen  from '../screens/record/RecordingScreen';
import UploadingScreen  from '../screens/record/UploadingScreen';
import SecuredScreen    from '../screens/record/SecuredScreen';
import SharedScreen     from '../screens/record/SharedScreen';

const Stack = createNativeStackNavigator<RecordStackParamList>();

export function RecordStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="Viewfinder" component={ViewfinderScreen} />
      <Stack.Screen name="Recording"  component={RecordingScreen} />
      <Stack.Screen name="Uploading"  component={UploadingScreen} />
      <Stack.Screen name="Secured"    component={SecuredScreen} />
      <Stack.Screen name="Shared"     component={SharedScreen} />
    </Stack.Navigator>
  );
}
