// Configuração pública do app web do Firebase. Sem ela, o app funciona só no aparelho.
const env = import.meta.env

export const firebaseConfig =
  env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID
    ? {
        apiKey: String(env.VITE_FIREBASE_API_KEY),
        projectId: String(env.VITE_FIREBASE_PROJECT_ID),
        authDomain: String(env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`),
      }
    : null

export type FirebaseConfig = NonNullable<typeof firebaseConfig>
