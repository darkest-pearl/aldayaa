import { graph } from '../../../../lib/module-policy';
import { estimate } from '../../../../lib/commercial';
import { readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";

import { z } from 'zod';
import { failure, handleApiError, success } from '../../../../lib/api-response';
import { prisma } from '../../../../lib/prisma';

const moduleSchema = z.string().trim().min(2).max(80);
const leadSchema = z.object({
  versionId: z.string().min(1).max(100).optional(),
  extras: z.array(moduleSchema).max(32).default([]),
  restaurantName: z.string().trim().min(2).max(160),
  contactName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(60),
  email: z.union([z.literal(''), z.string().trim().email().max(160)]).optional(),
  interestedModules: z.array(moduleSchema).max(12).optional(),
  message: z.string().trim().max(1200).optional(),
  companyWebsite: z.string().trim().max(200).optional(),
});

function cleanRequiredString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanOptionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizePhone(value) {
  return cleanRequiredString(value).replace(/[^\d+()\-\s]/g, '').replace(/\s+/g, ' ');
}

function normalizeEmail(value) {
  const cleaned = cleanOptionalString(value);
  return cleaned ? cleaned.toLowerCase() : null;
}

async function normalizeInterestedModules(tx, modules = []) {
  const requestedModules = [...new Set(modules)];
  if (requestedModules.length) {
    const available = graph(await tx.commercialModule.findMany());
    if (!requestedModules.every(key => available.has(key))) throw Object.assign(new Error('Module unavailable'), { status: 400 });
  }
  return { requestedModules };
}

function isLikelyBotSubmission(data) {
  return Boolean(data.companyWebsite);
}

export async function POST(request) {
  try {
    if (!process.env.DATABASE_URL) {
      return failure('Gateway lead capture is temporarily unavailable', 503);
    }

    const body = await readBody(request, 'leads');
    if (body instanceof Response) return body;
    const parsed = leadSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid lead request', 400, { details: parsed.error.flatten() });
    }

    const data = parsed.data;
    if (isLikelyBotSubmission(data)) {
      return success({ lead: null }, { status: 201 });
    }

    if (!data.versionId && data.extras.length) return failure('Select a published package', 400);
    const lead = await prisma.$transaction(async tx => {
      const selection = data.versionId ? await estimate(tx, data.versionId, data.extras) : await normalizeInterestedModules(tx, data.interestedModules);
      const interestedModules = data.versionId ? [selection.indicativePricing.name, ...selection.requestedModules]
        : selection.requestedModules;
      const created = await tx.gatewayLead.create({
        data: {
          ...selection,
          restaurantName: cleanRequiredString(data.restaurantName),
          contactName: cleanRequiredString(data.contactName),
          phone: normalizePhone(data.phone),
          email: normalizeEmail(data.email),
          interestedModules: interestedModules.length ? JSON.stringify(interestedModules) : null,
          message: cleanOptionalString(data.message),
        },
        select: {
          id: true,
          restaurantName: true,
          status: true,
          createdAt: true,
        },
      });
      await tx.commercialAudit.create({ data: { subject: created.id, actorId: 'applicant', action: 'NEW', detail: {} } });
      return { id: created.id, status: created.status };
    });
    return success({ lead }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
