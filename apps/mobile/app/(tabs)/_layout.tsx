import React from 'react';
import { Tabs } from 'expo-router';
import { DynamicIslandNav } from '../../src/components/DynamicIslandNav';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <DynamicIslandNav {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Table',
          freezeOnBlur: true,
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          title: 'Scan',
          freezeOnBlur: false,
        }}
      />
    </Tabs>
  );
}
