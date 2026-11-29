import { getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function getPhoneVerificationAuth() {
  const existing = getApps().find((a) => a.name === 'satly-phone-otp');
  const phoneApp = existing || initializeApp(firebaseConfig, 'satly-phone-otp');
  return getAuth(phoneApp);
}
