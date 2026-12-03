import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';

export async function registerImportRoutes(
  app: FastifyInstance,
  _deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  app.post('/imports', async (request) => {
    const { tenantId } = requireCustomer(request);
    let companyId: string | undefined;
    let file: { fileName: string; content: Buffer } | undefined;
    try {
      for await (const part of request.parts({
        limits: { fileSize: s.importMaxBytes, files: 1 },
      })) {
        if (part.type === 'file') {
          if (part.fieldname === 'file' && part.filename) {
            file = { fileName: part.filename, content: await part.toBuffer() };
          } else {
            await part.toBuffer();
          }
        } else if (part.fieldname === 'companyId' && typeof part.value === 'string') {
          companyId = part.value;
        }
      }
    } catch (err) {
      if ((err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new AppError('VALIDATION_FAILED', msg('import.tooLarge'), 413);
      }
      throw err;
    }
    if (!companyId || !z.uuid().safeParse(companyId).success) {
      throw new AppError('VALIDATION_FAILED', msg('import.companyRequired'), 400);
    }
    if (!file || file.content.length === 0) {
      throw new AppError('VALIDATION_FAILED', msg('import.fileRequired'), 400);
    }
    return s.importer.importFile(tenantId, companyId, file);
  });
}
