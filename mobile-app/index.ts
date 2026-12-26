import { registerRootComponent } from 'expo';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App)
// so Expo Go and native builds can mount the root component in a monorepo.
registerRootComponent(App);
