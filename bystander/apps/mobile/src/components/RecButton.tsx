import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { colors } from '@bystander/tokens';

type Props = {
  recording: boolean;
  onPress: () => void;
};

export function RecButton({ recording, onPress }: Props) {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (recording) {
      scale.value = withRepeat(
        withTiming(1.08, { duration: 600, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(scale);
      scale.value = withTiming(1, { duration: 200 });
    }
    return () => cancelAnimation(scale);
  }, [recording, scale]);

  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button">
      <Animated.View style={[styles.outer, pulseStyle]}>
        <View style={[styles.inner, recording ? styles.innerRecording : null]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: colors.text1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.rec,
  },
  innerRecording: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
});
