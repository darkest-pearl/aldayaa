import { hold } from '../../../../lib/subscription';
import { prisma } from '../../../../lib/prisma';
import { approved, scope } from '../../../../lib/payment-boundary';
import { signedEvent } from '../../../../lib/payment-adapter';

export async function POST(request) {
  const reply = (status) => new Response(null, { status });
  try {
    const signature = request.headers.get('stripe-signature');
    if (!signature || !request.body) return reply(400);
    const c = await approved(prisma);
    if (!c) return reply(503);
    const max = 65536;
    if (Number(request.headers.get('content-length')) > max) return reply(413);
    const reader = request.body.getReader();
    let size = 0;
    const chunks = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        return reply(413);
      }
      chunks.push(value);
    }
    let data;
    try {
      data = signedEvent(c, Buffer.concat(chunks), signature);
    } catch {
      return reply(400);
    }
    if (data)
      await prisma.$transaction(async (tx) => {
        const { riskCharge, ...event } = data;
        if (riskCharge)
          await hold(
            tx,
            c,
            riskCharge,
            event.eventType === 'charge.refunded' ? 'REFUND_ACCESS_REVIEW' : 'DISPUTE_REVIEW',
            event.relatedEntityId
          );
        await tx.paymentProviderEvent.createMany({
          data: [{ ...scope(c), ...event, status: 'QUEUED' }],
          skipDuplicates: true,
        });
      });
    return reply(204);
  } catch {
    return reply(503);
  }
}
