import type { FastifyError, FastifyInstance, RouteHandlerMethod } from 'fastify';
import { msg } from '../i18n/messages.pt-BR.js';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'COMPANY_LOCKED'
  | 'COMPANY_PAUSED'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_CERTIFICATE'
  | 'CERTIFICATE_MISMATCH'
  | 'REGISTRY_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'INTERNAL';

/** An expected failure. `code` is English; `message` is the pt-BR text shown to the user. */
export class AppError extends Error {
  override name = 'AppError';

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

interface ErrorEnvelope {
  error: { code: ErrorCode; message: string; details?: Record<string, unknown> };
}

function envelope(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ErrorEnvelope {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

/** Installs the JSON error envelope `{ error: { code, message, details? } }` and the 404 handler. */
export function registerErrorHandler(
  app: FastifyInstance,
  options: { notFoundHandler?: RouteHandlerMethod } = {},
): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send(envelope(error.code, error.message, error.details));
    }
    if (error.validation) {
      return reply.status(400).send(
        envelope('VALIDATION_FAILED', msg('errors.validationFailed'), {
          fields: error.validation.map((v) => ({ path: v.instancePath, message: v.message })),
        }),
      );
    }
    const status = error.statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      return reply
        .status(status)
        .send(envelope('VALIDATION_FAILED', msg('errors.validationFailed')));
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send(envelope('INTERNAL', msg('errors.internal')));
  });

  app.setNotFoundHandler(
    options.notFoundHandler ??
      ((_request, reply) => reply.status(404).send(envelope('NOT_FOUND', msg('errors.notFound')))),
  );
}
