import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import type { FirebaseConfig } from './config'

export interface CloudUser {
  uid: string
  email: string
  token(): Promise<string>
}

export interface Auth {
  onChange(listener: (user: CloudUser | null) => void): () => void
  signIn(): Promise<void>
  signOut(): Promise<void>
}

export function createAuth(config: FirebaseConfig): Auth {
  const auth = getAuth(initializeApp(config))
  auth.languageCode = 'pt-BR'
  const google = new GoogleAuthProvider()
  google.setCustomParameters({ prompt: 'select_account' })
  return {
    onChange: (listener) =>
      onAuthStateChanged(auth, (u) => listener(u && { uid: u.uid, email: u.email ?? 'sem e-mail', token: () => u.getIdToken() })),
    signIn: async () => void (await signInWithPopup(auth, google)),
    signOut: () => signOut(auth),
  }
}
