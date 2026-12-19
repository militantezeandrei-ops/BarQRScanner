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
          title: 'Home',
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          title: 'Scan',
        }}
      />
      <Tabs.Screen
        name="parcels"
        options={{
          title: 'Parcels',
        }}
      />
      <Tabs.Screen
        name="images"
        options={{
          title: 'Local',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Hub',
        }}
      />
    </Tabs>
  );
}
