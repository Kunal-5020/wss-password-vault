import { Alert, Linking } from 'react-native';

export const ZEROKEEP_APP_INFO = {
  name: 'ZeroKeep',
  tagline: 'SECURE WALLET & VAULT',
  creatorName: 'Kunal Bhadana',
  githubLabel: 'ZeroKeep',
  githubUrl: 'https://github.com/Kunal-5020/wss-password-vault',
  portfolioLabel: 'kunalbhadana.me',
  portfolioUrl: 'https://kunalbhadana.me',
} as const;

export async function openExternalUrl(url: string, label: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Cannot Open Link', `Please open ${label} in your browser:\n${url}`);
  }
}
