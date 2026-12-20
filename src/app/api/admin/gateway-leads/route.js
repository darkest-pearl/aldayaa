export const dynamic = "force-dynamic";

import { failure, handleApiError, success } from '../../../../lib/api-response';
import { requireOperator } from '../../../../lib/auth';
import {
  GATEWAY_LEAD_FOLLOW_UP_STATES,
  getGatewayLeadFollowUpState,
  isValidGatewayLeadStatus,
  normalizeGatewayLead,
} from '../../../../lib/gateway-leads';
import { prisma } from '../../../../lib/prisma';

function buildSearchFilter(search) {
  const query = search?.trim();
  if (!query) return {};

  return {
    OR: [
      { restaurantName: { contains: query, mode: 'insensitive' } },
      { contactName: { contains: query, mode: 'insensitive' } },
      { phone: { contains: query, mode: 'insensitive' } },
      { email: { contains: query, mode: 'insensitive' } },
    ],
  };
}

export async function GET(request) {
  try {
    await requireOperator(request, 'sales');

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status')?.trim();
    const search = searchParams.get('search')?.trim().slice(0,80);
    const followUpState = searchParams.get('followUpState')?.trim();

    if (status && !isValidGatewayLeadStatus(status)) {
      return failure('Invalid gateway lead status', 400);
    }

    if (followUpState && !GATEWAY_LEAD_FOLLOW_UP_STATES.includes(followUpState)) {
      return failure('Invalid gateway lead follow-up state', 400);
    }

    const page = Math.min(500, Math.max(0, parseInt(searchParams.get('page'), 10) || 0));
    const follow = { NEW: { status: 'NEW' }, ARCHIVED: { status: 'ARCHIVED' },
      CONTACTED: { status: { in: ['CONTACTED','QUALIFIED'] }, lastContactedAt: { not: null } },
      NEEDS_FOLLOW_UP: { status: { in: ['CONTACTED','QUALIFIED'] }, lastContactedAt: null } };
    const leads = await prisma.gatewayLead.findMany({
      where: {
        ...(status ? { status } : {}),
        ...buildSearchFilter(search),
        ...(followUpState ? { AND: [follow[followUpState]] } : {}),
      },
      take: 25, skip: page * 25, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    const normalizedLeads = leads.map(normalizeGatewayLead);
    const filteredLeads = followUpState
      ? normalizedLeads.filter((lead) => getGatewayLeadFollowUpState(lead).key === followUpState)
      : normalizedLeads;

    return success({ leads: filteredLeads });
  } catch (error) {
    return handleApiError(error);
  }
}
