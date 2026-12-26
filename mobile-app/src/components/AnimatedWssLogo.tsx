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
import Svg, { Circle } from 'react-native-svg';
import logoPng from '../../assets/logo.png';
import { useWssTheme } from '../theme/wss-theme';
import { PressableScale } from './Motion';
import { triggerHaptic } from './VaultUI';

interface AnimatedWssLogoProps {
  size?: number;
  unlocked?: boolean;
  showOrbit?: boolean;
  onPress?: () => void;
}

/**
 * UI-thread Reanimated 4 orbital emblem wrapping the Web Social Studio logo PNG,
 * respecting system Reduced Motion preferences.
 */
export function AnimatedWssLogo({
  size = 84,
  unlocked = false,
  showOrbit = true,
  onPress,
}: AnimatedWssLogoProps) {
  const { colors } = useWssTheme();
  const reduced = useReducedMotion();
  const orbitDeg = useSharedValue(0);
  const counterDeg = useSharedValue(360);
  const pulse = useSharedValue(0);
  const enterScale = useSharedValue(reduced ? 1 : 0.9);

  useEffect(() => {
    if (reduced) {
      enterScale.set(1);
      pulse.set(0.5);
      return;
    }

    enterScale.set(withSpring(1, { duration: 400, dampingRatio: 1, reduceMotion: ReduceMotion.System }));
    orbitDeg.set(withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1, false));
    counterDeg.set(withRepeat(withTiming(0, { duration: 20000, easing: Easing.linear }), -1, false));
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 1900, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );
  }, [counterDeg, enterScale, orbitDeg, pulse, reduced]);

  const wrapperStyle = useAnimatedStyle(() => ({
    transform: [{ scale: enterScale.get() }],
  }));

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitDeg.get()}deg` }],
  }));

  const counterStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${counterDeg.get()}deg` }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + pulse.get() * 0.34,
    transform: [{ scale: 0.92 + pulse.get() * 0.18 }],
  }));

  const accentPrimary = unlocked ? colors.success : colors.primaryBright;
  const accentSecondary = unlocked ? '#10B981' : colors.primary;
  const coreSize = Math.round(size * 0.72);

  return (
    <PressableScale
      onPress={() => {
        triggerHaptic('light');
        onPress?.();
      }}
    >
      <Animated.View style={[styles.wrapper, { width: size, height: size }, wrapperStyle]}>
        <Animated.View
          style={[
            styles.glowHalo,
            {
              width: size * 0.9,
              height: size * 0.9,
              borderRadius: size,
              backgroundColor: accentSecondary,
            },
            glowStyle,
          ]}
        />

        {showOrbit && (
          <Animated.View style={[StyleSheet.absoluteFill, orbitStyle]}>
            <Svg width={size} height={size} viewBox="0 0 120 120">
              <Circle
                cx="60"
                cy="60"
                r="55"
                stroke={accentPrimary}
                strokeOpacity={0.4}
                strokeWidth="1.2"
                strokeDasharray="6 6"
                fill="none"
              />
              <Circle cx="60" cy="5" r="3.6" fill={colors.textSoft} />
              <Circle cx="107" cy="88" r="3.1" fill={accentPrimary} />
              <Circle cx="13" cy="88" r="3.1" fill={accentSecondary} />
            </Svg>
          </Animated.View>
        )}

        {showOrbit && (
          <Animated.View style={[StyleSheet.absoluteFill, counterStyle]}>
            <Svg width={size} height={size} viewBox="0 0 120 120">
              <Circle
                cx="60"
                cy="60"
                r="46"
                stroke={accentSecondary}
                strokeOpacity={0.45}
                strokeWidth="1"
                strokeDasharray="2 8"
                fill="none"
              />
              <Circle cx="60" cy="14" r="2.3" fill={accentPrimary} />
              <Circle cx="60" cy="106" r="2.3" fill={accentPrimary} />
            </Svg>
          </Animated.View>
        )}

        <View
          style={[
            styles.logoCore,
            {
              width: coreSize,
              height: coreSize,
              borderRadius: coreSize / 2,
              borderColor: unlocked ? 'rgba(34, 197, 94, 0.5)' : 'rgba(182, 103, 255, 0.45)',
              backgroundColor: colors.bg,
            },
          ]}
        >
          <Image
            source={logoPng}
            style={{ width: coreSize, height: coreSize }}
            resizeMode="cover"
          />
        </View>
      </Animated.View>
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
  },
  logoCore: {
    overflow: 'hidden',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
