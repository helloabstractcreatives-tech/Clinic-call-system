import fs from 'node:fs';
import path from 'node:path';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let adminApp: App | null = null;

export function getFirebaseProjectId(): string | null {
  const fromEnvironment =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT;

  if (fromEnvironment?.trim()) return fromEnvironment.trim();

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    try {
      const serviceAccount = JSON.parse(serviceAccountJson) as ServiceAccount;
      if (typeof serviceAccount.projectId === 'string' && serviceAccount.projectId.trim()) {
        return serviceAccount.projectId.trim();
      }
    } catch (error) {
      console.error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  }

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  try {
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
        projectId?: string;
      };
      if (config.projectId?.trim() && config.projectId !== 'remixed-project-id') {
        return config.projectId.trim();
      }
    }
  } catch (error) {
    console.error('Unable to read firebase-applet-config.json:', error);
  }

  return null;
}

export function getFirebaseAdminApp(): App {
  if (adminApp) return adminApp;

  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error(
      'Firebase is not configured. Set FIREBASE_PROJECT_ID and provide server credentials.'
    );
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  let credential;

  if (serviceAccountJson) {
    let serviceAccount: ServiceAccount;
    try {
      serviceAccount = JSON.parse(serviceAccountJson) as ServiceAccount;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain the full service-account JSON object.');
    }

    if (!serviceAccount.projectId || !serviceAccount.clientEmail || !serviceAccount.privateKey) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key.');
    }

    credential = cert(serviceAccount);
  } else {
    // Cloud Run provides Application Default Credentials. On other hosts,
    // configure FIREBASE_SERVICE_ACCOUNT_JSON as a server-side secret.
    credential = applicationDefault();
  }

  adminApp =
    getApps()[0] ??
    initializeApp({
      credential,
      projectId,
    });

  return adminApp;
}

export function getAdminFirestore() {
  return getFirestore(getFirebaseAdminApp());
}

export function getAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}
