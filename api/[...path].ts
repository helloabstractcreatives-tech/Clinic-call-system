import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Request as ExpressRequest, Response as ExpressResponse, Express } from 'express';
import { createExpressApp } from '../server';

export const config = {
  api: {
    // Preserve the raw request stream so Express can capture the exact bytes
    // required for Meta's X-Hub-Signature-256 verification.
    bodyParser: false,
    externalResolver: true,
  },
};

let appPromise: Promise<Express> | null = null;

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  try {
    appPromise ??= createExpressApp();
    const app = await appPromise;
    app(req as unknown as ExpressRequest, res as unknown as ExpressResponse);
  } catch (error) {
    console.error('Tanvi Call Assistant API initialization failed:', error);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Backend initialization failed. Check Firebase Admin environment variables and Firestore access.',
      });
    }
  }
}
