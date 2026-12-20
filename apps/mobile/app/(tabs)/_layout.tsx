import React from 'react';
import { Tabs } from 'expo-router';
import { DynamicIslandNav } from '../../src/components/DynamicIslandNav';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <DynamicIslandNav {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Table',
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          title: 'Scan',
        }}
      />
    </Tabs>
  );
}
