import { z } from 'zod';
import { ORDER_SOURCES } from './order-status';

export const demoOrderProof = z.object({
  reference: z.string().trim().min(3).max(100),
  phone: z.string().trim().min(4).max(60),
}).transform(({ reference, phone }) => ({ reference, phone, orderSource: ORDER_SOURCES.CUSTOMER }));
