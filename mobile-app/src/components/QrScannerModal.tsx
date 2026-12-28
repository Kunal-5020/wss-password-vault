import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT } from './Motion';
import { IconButton, PrimaryGradientButton, SecondaryButton, triggerHaptic } from './VaultUI';

interface QrScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScanned: (data: string) => void;
}

/**
 * Ephemeral offline QR scanner for 2FA otpauth:// setup codes.
 * Camera frames stay strictly in hardware preview with zero image capture or disk writes.
 */
export function QrScannerModal({ visible, onClose, onScanned }: QrScannerModalProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    handledRef.current = false;
    setScanError(null);
    setTorchOn(false);
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().catch(() => undefined);
    }
  }, [permission, requestPermission, visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (handledRef.current) return;
    const raw = (result.data ?? '').trim();
    if (!raw) return;

    if (!raw.toLowerCase().startsWith('otpauth://') && !/^[A-Za-z2-7\s=-]{8,}$/.test(raw)) {
      setScanError('Not a valid 2FA authenticator QR code. Try another QR or enter key manually.');
      return;
    }

    handledRef.current = true;
    triggerHaptic('success');
    onScanned(raw);
    onClose();
  }

  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(180).easing(EASE_OUT)}
      exiting={FadeOut.duration(150)}
      style={styles.overlay}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <IconButton
            icon="close"
            size={20}
            color={colors.text}
            accessibilityLabel="Close QR scanner"
            onPress={onClose}
          />
          <Text style={styles.title}>Scan 2FA QR Code</Text>
          <IconButton
            icon={torchOn ? 'flash' : 'flash-outline'}
            size={20}
            color={torchOn ? '#F59E0B' : colors.text}
            accessibilityLabel="Toggle flashlight"
            onPress={() => setTorchOn((t) => !t)}
          />
        </View>

        {!permission?.granted ? (
          <View style={styles.permCard}>
            <View style={styles.permIcon}>
              <Ionicons name="qr-code-outline" size={34} color="#22D3EE" />
            </View>
            <Text style={styles.permTitle}>Camera Permission Needed</Text>
            <Text style={styles.permBody}>
              ZeroKeep uses your camera strictly to read the 2FA QR code locally — nothing is saved
              or uploaded.
            </Text>
            <PrimaryGradientButton
              label="Allow Camera Access"
              icon="camera-outline"
              onPress={() => requestPermission().catch(() => undefined)}
            />
            <SecondaryButton
              variant="ghost"
              label="Enter Setup Key Manually"
              onPress={onClose}
            />
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />

            <View style={styles.reticleOverlay} pointerEvents="none">
              <View style={styles.reticleBox} />
              <Text style={styles.reticleHint}>
                Point camera at the 2FA QR code on your screen
              </Text>
              {scanError ? <Text style={styles.errorBanner}>{scanError}</Text> : null}
            </View>
          </View>
        )}
      </SafeAreaView>
    </Animated.View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  overlay: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
    zIndex: 220,
  },
  safe: {
    flex: 1,
    justifyContent: 'space-between' as const,
  },
  topBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 18,
    paddingVertical: 12,
    zIndex: 10,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800' as const,
  },
  cameraWrap: {
    flex: 1,
    margin: 18,
    borderRadius: WSS_RADIUS.xl,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  reticleOverlay: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    gap: 18,
  },
  reticleBox: {
    width: 220,
    height: 220,
    borderRadius: WSS_RADIUS.xl,
    borderWidth: 2.5,
    borderColor: '#22D3EE',
    backgroundColor: 'transparent',
  },
  reticleHint: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    backgroundColor: 'rgba(7, 6, 13, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: WSS_RADIUS.pill,
    overflow: 'hidden' as const,
  },
  errorBanner: {
    color: c.dangerText,
    fontSize: 12.5,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    backgroundColor: 'rgba(7, 6, 13, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: WSS_RADIUS.md,
  },
  permCard: {
    margin: 22,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 22,
    alignItems: 'center' as const,
    gap: 12,
  },
  permIcon: {
    width: 64,
    height: 64,
    borderRadius: 99,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  permTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
  },
  permBody: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center' as const,
  },
});
