import React from 'react';
import { Pressable, View } from 'react-native';

interface ToggleSwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel: string;
}

/**
 * Custom accessible toggle switch avoiding React Native 0.76 Fabric Android <Switch> bugs.
 */
export function ToggleSwitch({
  value,
  onValueChange,
  accessibilityLabel,
}: ToggleSwitchProps) {
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      className="w-12 h-7 rounded-full p-0.5 justify-center shrink-0"
      style={{ backgroundColor: value ? '#10B981' : '#CBD5E1' }}
    >
      <View
        className="w-6 h-6 rounded-full bg-white"
        style={{
          alignSelf: value ? 'flex-end' : 'flex-start',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.2,
          shadowRadius: 1.5,
          elevation: 2,
        }}
      />
    </Pressable>
  );
}
