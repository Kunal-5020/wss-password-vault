import React, { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import logoPng from '../../assets/logo.png';
import { PressableScale } from './Motion';
import { triggerHaptic } from './VaultUI';

interface AnimatedWssLogoProps {
  size?: number;
  unlocked?: boolean;
  showOrbit?: boolean;
  onPress?: () => void;
}

/**
 * Clean, single ambient breathing gradient halo behind the ZeroKeep emblem.
 * No cluttered dashed rings or rotating dots.
 */
export function AnimatedWssLogo({
  size = 84,
  unlocked = false,
  showOrbit = true,
  onPress,
}: AnimatedWssLogoProps) {
  const reduced = useReducedMotion();
  const breath = useSharedValue(0);
  const enterScale = useSharedValue(reduced ? 1 : 0.94);

  useEffect(() => {
    if (reduced) {
      enterScale.set(1);
      breath.set(0.45);
      return;
    }

    enterScale.set(
      withSpring(1, { duration: 420, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
    );

    if (showOrbit) {
      breath.set(0);
      breath.set(
        withRepeat(
          withSequence(
            withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          false,
        ),
      );
    } else {
      breath.set(0.35);
    }
  }, [breath, enterScale, reduced, showOrbit]);

  const wrapperStyle = useAnimatedStyle(() => ({
    transform: [{ scale: enterScale.get() }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.28 + breath.get() * 0.28,
    transform: [{ scale: 0.94 + breath.get() * 0.14 }],
  }));

  const coreSize = Math.round(size * 0.72);
  const haloSize = Math.round(size * 1.04);

  const haloColors: readonly [string, string, string] = unlocked
    ? ['rgba(16, 185, 129, 0.42)', 'rgba(34, 211, 238, 0.22)', 'rgba(124, 58, 237, 0.14)']
    : ['rgba(139, 92, 246, 0.48)', 'rgba(56, 189, 248, 0.28)', 'rgba(88, 28, 135, 0.18)'];

  const emblem = (
    <Animated.View style={[styles.wrapper, { width: size, height: size }, wrapperStyle]}>
      <Animated.View
        style={[
          styles.glowHalo,
          {
            width: haloSize,
            height: haloSize,
            borderRadius: haloSize / 2,
          },
          haloStyle,
        ]}
      >
        <LinearGradient
          colors={haloColors}
          start={{ x: 0.15, y: 0.1 }}
          end={{ x: 0.85, y: 0.9 }}
          style={[styles.haloGradient, { borderRadius: haloSize / 2 }]}
        />
      </Animated.View>

      <View
        style={[
          styles.logoCore,
          {
            width: coreSize,
            height: coreSize,
            borderRadius: coreSize / 2,
            borderColor: unlocked ? 'rgba(52, 211, 153, 0.50)' : 'rgba(167, 139, 250, 0.42)',
            backgroundColor: '#090D18',
          },
        ]}
      >
        <Image
          source={logoPng}
          style={{ width: coreSize, height: coreSize }}
          resizeMode="contain"
        />
      </View>
    </Animated.View>
  );

  if (!onPress) return emblem;

  return (
    <PressableScale
      accessibilityLabel="ZeroKeep Emblem"
      onPress={() => {
        triggerHaptic('light');
        onPress();
      }}
    >
      {emblem}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowHalo: {
    position: 'absolute',
    overflow: 'hidden',
  },
  haloGradient: {
    flex: 1,
  },
  logoCore: {
    overflow: 'hidden',
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
});
