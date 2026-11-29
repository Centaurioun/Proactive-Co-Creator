/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import {
  r2ConfigureRequestSchema,
  r2ListSnapshotsRequestSchema,
  r2ObjectKeyRequestSchema,
  r2UploadSnapshotRequestSchema,
} from '../../shared/recoveryAndR2Types.ts';
import { hasSameOriginLocalRequest, requireLoopback } from '../providers/localOriginGuard.ts';
import { defaultR2BackupRuntime, R2AdapterError, type R2BackupRuntime } from './r2Runtime.ts';

export interface R2BackupRouterOptions {
  runtime?: R2BackupRuntime;
  /** Test-only override when testing Express router in memory via non-loopback mock req. Never set in production. */
  bypassLoopbackGuardForTests?: boolean;
}

function sendR2Error(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof R2AdapterError) {
    res.status(err.statusCode).json({
      error: {
        code: err.category.toUpperCase(),
        category: err.category,
        message: err.message,
      },
    });
    return;
  }
  res.status(500).json({
    error: {
      code: 'R2_ERROR',
      category: 'network',
      message: err instanceof Error ? err.message : fallbackMessage,
    },
  });
}

export function createR2BackupRouter(options: R2BackupRouterOptions = {}): Router {
  const router = express.Router();
  const runtime = options.runtime ?? defaultR2BackupRuntime;
  const guard = options.bypassLoopbackGuardForTests
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : requireLoopback;

  const isLocal = (req: Request) =>
    options.bypassLoopbackGuardForTests ? true : hasSameOriginLocalRequest(req);

  router.get('/status', (req: Request, res: Response) => {
    res.json(runtime.getStatus(isLocal(req)));
  });

  router.post('/configure', guard, (req: Request, res: Response) => {
    const parsed = r2ConfigureRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          category: 'validation',
          message: parsed.error.issues[0]?.message || 'Invalid R2 configuration payload.',
        },
      });
      return;
    }
    try {
      const status = runtime.configure(parsed.data);
      res.json(status);
    } catch (err) {
      sendR2Error(res, err, 'Failed to configure Cloudflare R2 session.');
    }
  });

  router.delete('/session', guard, (_req: Request, res: Response) => {
    res.json(runtime.clearSession());
  });

  router.post('/test', guard, async (req: Request, res: Response) => {
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const result = await runtime.testConnection(controller.signal);
      res.status(result.ok ? 200 : 502).json(result);
    } catch (err) {
      sendR2Error(res, err, 'R2 connection check failed.');
    }
  });

  // Route-scoped 24 MiB JSON body parser strictly for ciphertext snapshot upload
  router.post(
    '/upload',
    guard,
    express.json({ limit: '24mb' }),
    async (req: Request, res: Response) => {
      const parsed = r2UploadSnapshotRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            category: 'validation',
            message: parsed.error.issues[0]?.message || 'Invalid encrypted snapshot upload payload.',
          },
        });
        return;
      }
      const controller = new AbortController();
      req.on('close', () => controller.abort());
      try {
        const result = await runtime.uploadEncryptedSnapshot(parsed.data, controller.signal);
        res.status(201).json(result);
      } catch (err) {
        sendR2Error(res, err, 'Encrypted snapshot upload failed.');
      }
    }
  );

  router.post('/list', guard, async (req: Request, res: Response) => {
    const parsed = r2ListSnapshotsRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          category: 'validation',
          message: parsed.error.issues[0]?.message || 'Invalid R2 list request.',
        },
      });
      return;
    }
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const result = await runtime.listSnapshots(parsed.data, controller.signal);
      res.json(result);
    } catch (err) {
      sendR2Error(res, err, 'Could not list R2 snapshots.');
    }
  });

  router.post('/head', guard, async (req: Request, res: Response) => {
    const parsed = r2ObjectKeyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          category: 'validation',
          message: parsed.error.issues[0]?.message || 'Invalid snapshot object key.',
        },
      });
      return;
    }
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const result = await runtime.headSnapshot(parsed.data.objectKey, controller.signal);
      res.json(result);
    } catch (err) {
      sendR2Error(res, err, 'Could not reconcile R2 snapshot via HEAD.');
    }
  });

  router.post('/download', guard, async (req: Request, res: Response) => {
    const parsed = r2ObjectKeyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          category: 'validation',
          message: parsed.error.issues[0]?.message || 'Invalid snapshot object key.',
        },
      });
      return;
    }
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const result = await runtime.downloadSnapshot(parsed.data.objectKey, controller.signal);
      res.json(result);
    } catch (err) {
      sendR2Error(res, err, 'Could not download encrypted R2 snapshot.');
    }
  });

  router.post('/delete', guard, async (req: Request, res: Response) => {
    const parsed = r2ObjectKeyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          category: 'validation',
          message: parsed.error.issues[0]?.message || 'Invalid snapshot object key.',
        },
      });
      return;
    }
    const controller = new AbortController();
    req.on('close', () => controller.abort());
    try {
      const result = await runtime.deleteSnapshot(parsed.data.objectKey, controller.signal);
      res.json(result);
    } catch (err) {
      sendR2Error(res, err, 'Could not delete R2 snapshot.');
    }
  });

  return router;
}
