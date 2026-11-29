import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, disableNetwork, enableNetwork, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Test-only emulator mode: impossible in a production build or a non-loopback browser.
const emulatorMode=import.meta.env.DEV&&import.meta.env.VITE_KRAM_EMULATOR==='1'&&['localhost','127.0.0.1'].includes(window.location.hostname);
const app = initializeApp(emulatorMode?{apiKey:'demo-key',authDomain:'localhost',projectId:'demo-kram',appId:'1:123:web:demo'}:firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Standardize Google Auth Custom Parameters
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

// Use standard Firestore with ignoreUndefinedProperties to prevent iframe/sandboxing locks and handle undefined fields gracefully
const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  ...(!emulatorMode?{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})}:{})
}, emulatorMode?'(default)':(firebaseConfig as any).firestoreDatabaseId || '(default)');
if(emulatorMode){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(db,'127.0.0.1',8080);}

export { auth, db, googleProvider };
export default app;

// Used only by disposable emulator tests; never changes network state in production.
export async function setEmulatorNetwork(online:boolean){if(!emulatorMode)throw new Error('Emulator only');return online?enableNetwork(db):disableNetwork(db);}
