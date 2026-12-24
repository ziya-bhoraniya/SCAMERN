import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Pass the explicit database ID provisioned for this applet
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    authenticated: boolean;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    providerIds: string[];
  };
}

export class FirestoreOperationError extends Error {
  public readonly code: string;
  public readonly operationType: OperationType;
  public readonly diagnosticSummary?: string;

  constructor(
    code: string,
    operationType: OperationType,
    diagnosticSummary?: string
  ) {
    super('Unable to complete the requested account operation.');
    this.name = 'FirestoreOperationError';
    this.code = code;
    this.operationType = operationType;
    this.diagnosticSummary = diagnosticSummary;
  }
}

function extractSafeErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const raw = String((error as { code: unknown }).code);
    // Allow only standard short kebab-case/alphanumeric error codes (never messages or PII)
    if (/^[a-z0-9/_-]{1,64}$/i.test(raw)) {
      return raw.replace(/^firestore\//i, '');
    }
  }
  return 'unknown';
}

function redactPath(path: string | null): string | null {
  if (!path) return null;
  return path.replace(/^users\/[^/]+/, 'users/[redacted]');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  options?: {
    diagnostics?: Record<string, unknown>;
    diagnosticSummary?: string;
  }
): never {
  const safePath = redactPath(path);
  const code = extractSafeErrorCode(error);
  const errInfo: FirestoreErrorInfo & { diagnostics?: Record<string, unknown> } = {
    error: error instanceof Error ? error.name : 'FirestoreError',
    code,
    authInfo: {
      authenticated: Boolean(auth.currentUser),
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId) ||
        [],
    },
    operationType,
    path: safePath,
    ...(options?.diagnostics ? { diagnostics: options.diagnostics } : {}),
  };
  console.error('Firestore operation failed:', JSON.stringify(errInfo));
  throw new FirestoreOperationError(
    code,
    operationType,
    options?.diagnosticSummary
  );
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
