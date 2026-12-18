import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface ScreenHeaderProps {
  title: string;
  backLabel?: string;
  rightSlot?: React.ReactNode;
  dark?: boolean;
}

export function ScreenHeader({
  title,
  backLabel = 'Back',
  rightSlot,
  dark = false,
}: ScreenHeaderProps) {
  const router = useRouter();

  return (
    <View
      className={`px-4 py-3 flex-row items-center justify-between border-b ${
        dark
          ? 'bg-dark-surface-container-low border-dark-outline-variant'
          : 'bg-light-surface-container-lowest border-light-outline-variant'
      }`}
    >
      <Pressable
        onPress={() => router.back()}
        className="flex-row items-center gap-1 min-w-[64px] active:opacity-70"
      >
        <MaterialIcons
          name="arrow-back"
          size={20}
          color={dark ? '#F8FAFC' : '#0F172A'}
        />
        <Text
          className={`font-medium text-sm ${
            dark ? 'text-dark-on-surface' : 'text-light-on-surface'
          }`}
        >
          {backLabel}
        </Text>
      </Pressable>

      <Text
        className={`font-medium text-base ${
          dark ? 'text-dark-on-surface' : 'text-light-on-surface'
        }`}
        numberOfLines={1}
      >
        {title}
      </Text>

      <View className="min-w-[64px] items-end">{rightSlot ?? null}</View>
    </View>
  );
}
