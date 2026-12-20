import { orderAmount } from '../../../lib/money';
import { demoWrite } from '../../../lib/demo-write';
import { demoDenied } from '../../../lib/entitlements';
import { renderModules, publicWrite } from '../../../lib/entitlements';
import { demoAcceptsPublicRequests } from '../../../lib/restaurants';
import { publicRestaurant } from '../../../lib/tenant-policy';
import { checkOrigin, readBody } from '../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../lib/prisma';
import { requireAdmin } from '../../../lib/auth';
import { handleApiError, success, failure } from '../../../lib/api-response';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../lib/features';
import { generateReference } from "../../../lib/reference";
import { getRestaurantProfile } from '../../../lib/restaurant-profile';
import { sendWhatsAppMessage } from "../../../lib/whatsapp";
import { DEMO_RESTAURANT_SLUG, withDemoRestaurantData, withDemoRestaurantWhere } from '../../../lib/restaurants';
import {
  ORDER_CONTEXTS,
  ORDER_SOURCES,
  ORDER_STATUSES,
  canTransitionOrderStatus,
  getOrderStatusLabel,
  isValidOrderStatus,
} from '../../../lib/order-status';

const itemSchema = z.object({
  id: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(99),
});

const orderSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(4).max(60),
  deliveryType: z.enum(['DELIVERY', 'PICKUP']),
  address: z.string().max(1200).optional().nullable(),
  notes: z.string().max(1200).optional().nullable(),
  items: z.array(itemSchema).min(1).max(100),
  paidOnline: z.boolean().optional(),
  notifyWhenReady: z.boolean().optional(),
  restaurantSlug: z.string().trim().min(1).max(160).optional().nullable(),
  tableSlug: z.string().trim().min(1).max(80).optional().nullable(),
  table: z.string().trim().min(1).max(80).optional().nullable(),
  tableToken: z.string().trim().min(8).max(200).optional().nullable(),
});

const updateSchema = z.object({
  id: z.string().min(3),
  status: z.string().refine(isValidOrderStatus, 'Invalid order status'),
});
const deleteSchema = z.object({ id: z.string().min(3) });

function getRequestedTableSlug(orderData) {
  const rawSlug = orderData.tableSlug || orderData.table || '';
  return typeof rawSlug === 'string' ? rawSlug.trim() : '';
}

function getRequestedTableToken(orderData) {
  return typeof orderData.tableToken === 'string' ? orderData.tableToken.trim() : '';
}

function normalizeOrderRestaurantSlug(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

async function resolveOrderCreationContext(restaurantSlug) {
  const normalizedSlug = normalizeOrderRestaurantSlug(restaurantSlug);

  if (!normalizedSlug || normalizedSlug === DEMO_RESTAURANT_SLUG) {
    if (!await demoAcceptsPublicRequests('ONLINE_ORDERING')) return { error: failure('Restaurant unavailable', 404) };
    return {
      isDemoRestaurant: true,
      restaurantId: DEMO_RESTAURANT_SLUG,
      profile: await getRestaurantProfile({ fallbackOnError: false }),
    };
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true, slug: true, status: true },
  });

  if (!publicRestaurant(restaurant) || !(await renderModules(restaurant.id)).has('ONLINE_ORDERING')) {
    return {
      error: failure('Restaurant online ordering is not available', 404),
    };
  }

  const [profile, settings] = await Promise.all([
    prisma.restaurantProfile.findUnique({
      where: { restaurantId: restaurant.id },
      select: { id: true, currency: true, enabledFeatures: true },
    }),
    prisma.restaurantSettings.findUnique({
      where: { restaurantId: restaurant.id },
      select: { id: true },
    }),
  ]);

  if (!profile || !settings) {
    return {
      error: failure('Restaurant online ordering is not initialized yet', 404),
    };
  }

  if (!isFeatureEnabled(profile.enabledFeatures, FEATURE_KEYS.ONLINE_ORDERING)) {
    return {
      error: failure('Online ordering is not available for this restaurant', 400),
    };
  }

  return {
    isDemoRestaurant: false,
    restaurantId: restaurant.id,
    profile,
  };
}

/* ----------------------------- GET (Admin Only) ----------------------------- */
export async function GET(request) {
  const unavailable = await demoDenied('ONLINE_ORDERING');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const orders = await prisma.order.findMany({
      where: withDemoRestaurantWhere(),
      orderBy: { createdAt: 'desc' },
      include: { items: { where: withDemoRestaurantWhere() }, table: true },
    });
    return success({ orders });
  } catch (error) {
    console.error('Orders GET error:');
    return handleApiError(error);
  }
}

/* ----------------------------- POST (Public) ----------------------------- */
/** 
 * Places a new order:
 * - Validates fields
 * - Generates a unique reference number
 * - Stores reference in the DB
 * - Returns reference to user
 */
export async function POST(request) {
  try {
    const body = await readBody(request, 'orders');
    if (body instanceof Response) return body;
    const requestedTableSlugFromBody = getRequestedTableSlug(body);
    // Table-context orders reuse PICKUP until the schema supports a dedicated DINE_IN mode.
    const orderType = requestedTableSlugFromBody ? 'PICKUP' : body.deliveryType;
    const notifyWhenReady =
      orderType === "DELIVERY" ? false : Boolean(body.notifyWhenReady);

    // validate incoming data
    const parsed = orderSchema.safeParse({
      ...body,
      deliveryType: orderType,
      notifyWhenReady,
    });
    if (!parsed.success) {
      return failure("Invalid order data", 400, { details: parsed.error.flatten() });
    }

    const orderContext = await resolveOrderCreationContext(parsed.data.restaurantSlug);
    if (orderContext.error) return orderContext.error;

    if (!isFeatureEnabled(orderContext.profile.enabledFeatures, FEATURE_KEYS.ONLINE_ORDERING)) {
      return failure('Online ordering is not available', 403);
    }

    const requestedTableSlug = getRequestedTableSlug(parsed.data);
    const requestedTableToken = getRequestedTableToken(parsed.data);
    let tableContext = null;

    if (requestedTableSlug) {
      if (!requestedTableToken) {
        return failure('Table ordering is not available for this table', 400);
      }

      if (!isFeatureEnabled(orderContext.profile.enabledFeatures, FEATURE_KEYS.TABLE_QR_ORDERING)) {
        return failure('Table ordering is not available', 400);
      }

      tableContext = await prisma.restaurantTable.findFirst({
        where: orderContext.isDemoRestaurant
          ? withDemoRestaurantWhere({ slug: requestedTableSlug, qrToken: requestedTableToken, isActive: true })
          : { restaurantId: orderContext.restaurantId, slug: requestedTableSlug, qrToken: requestedTableToken, isActive: true },
        select: { id: true, label: true, slug: true },
      });

      if (!tableContext) {
        return failure('Table ordering is not available for this table', 400);
      }
    }
    const hasTableContext = Boolean(tableContext);

    if (
      !hasTableContext && parsed.data.deliveryType === 'DELIVERY' &&
      (!parsed.data.address || !parsed.data.address.trim())
    ) {
      return failure('Delivery address is required for delivery orders', 400);
    }

    return await publicWrite(orderContext.restaurantId, tableContext ? 'TABLE_QR_ORDERING' : 'ONLINE_ORDERING', async (prisma) => {
      const itemIds = [...new Set(parsed.data.items.map((item) => item.id))];
      const menuItems = await prisma.menuItem.findMany({
        where: orderContext.isDemoRestaurant
          ? withDemoRestaurantWhere({ id: { in: itemIds } })
          : { id: { in: itemIds }, restaurantId: orderContext.restaurantId },
        select: { id: true, name: true, price: true, isAvailable: true },
      });
      const menuItemsById = new Map(menuItems.map((item) => [item.id, item]));
      const missingItem = parsed.data.items.find((item) => !menuItemsById.has(item.id));
      if (missingItem) {
        return failure("One or more menu items are no longer available", 400);
      }

      const unavailableItem = parsed.data.items.find((item) => !menuItemsById.get(item.id)?.isAvailable);
      if (unavailableItem) {
        return failure("One or more menu items are no longer available", 400);
      }

      const orderItems = parsed.data.items.map((item) => {
        const menuItem = menuItemsById.get(item.id);
        return {
          itemId: menuItem.id,
          name: menuItem.name,
          price: menuItem.price,
          quantity: item.quantity,
          menuItemId: menuItem.id,
        };
      });

      const { currency } = await prisma.restaurantProfile.findUniqueOrThrow({
        where: { restaurantId: orderContext.restaurantId }, select: { currency: true },
      });
      const totalPrice = orderAmount(orderItems, currency);

      // generate UNIQUE reference
      const reference = generateReference();
      const paidOnline = false; // Only a verified provider event can establish payment.
      const orderNotifyWhenReady = orderContext.isDemoRestaurant && !hasTableContext ? notifyWhenReady : false;

      const orderData = {
        restaurantId: orderContext.restaurantId,
        reference, // important!
        name: parsed.data.name,
        phone: parsed.data.phone,
        deliveryType: parsed.data.deliveryType,
        address: hasTableContext
          ? null
          : parsed.data.deliveryType === "DELIVERY"
            ? parsed.data.address.trim()
            : null,
        notes: parsed.data.notes || null,
        paidOnline,
        notifyWhenReady: orderNotifyWhenReady,
        currency, totalPrice,
        tableId: tableContext?.id || null,
        tableLabel: tableContext?.label || null,
        tableSlug: tableContext?.slug || null,
        orderContext: tableContext ? ORDER_CONTEXTS.TABLE : ORDER_CONTEXTS.STANDARD,
        orderSource: ORDER_SOURCES.CUSTOMER,
        items: {
          create: orderItems,
        },
      };

      // create order
      const order = await prisma.order.create({
        data: orderContext.isDemoRestaurant ? withDemoRestaurantData(orderData) : orderData,
        include: { items: true },
      });

      return success({
        order,
        reference, // send to client for display
      });
    });
  } catch (error) {
    if (error?.code === 'FORBIDDEN') return failure('Restaurant unavailable', 403);
    if (error?.status === 400) return failure('Menu price unavailable for this currency. Contact the restaurant.', 409);
    console.error("Order POST error:");
    return failure("Unable to place order", 500);
  }
}

/* ----------------------------- PUT (Admin Only) ----------------------------- */
export async function PUT(request) {
  const unavailable = await demoDenied('ONLINE_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success)
      return failure('Invalid order update', 400, {
        details: parsed.error.flatten(),
      });

    const existingOrder = await prisma.order.findFirst({
      where: withDemoRestaurantWhere({ id: parsed.data.id }),
      select: { id: true, status: true },
    });

    if (!existingOrder) {
      return failure('Order not found', 404);
    }

    if (!canTransitionOrderStatus(existingOrder.status, parsed.data.status)) {
      return failure(
        `Cannot move order from ${getOrderStatusLabel(existingOrder.status)} to ${getOrderStatusLabel(parsed.data.status)}.`,
        400
      );
    }

    const order = await demoWrite(request, 'ONLINE_ORDERING', (prisma) => prisma.order.update({
      where: { id: parsed.data.id, status: existingOrder.status, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData({ status: parsed.data.status }),
    }));

    if (
      existingOrder.status !== ORDER_STATUSES.COMPLETED &&
      order.status === ORDER_STATUSES.COMPLETED &&
      order.deliveryType === "PICKUP" &&
      order.notifyWhenReady === true &&
      order.phone && !await demoDenied('CONTACT_WHATSAPP')
    ) {
      try {
        await sendWhatsAppMessage(
          order.phone,
          `Your order ${order.reference} is ready for pickup at Demo Restaurant.`
        );
      } catch (err) {
        console.error('Failed to send WhatsApp notification:');
      }
    }

    return success({
      reference: order.reference,
      order,
    });

  } catch (error) {
    return handleApiError(error);
  }
}

/* ----------------------------- DELETE (Admin Only) ----------------------------- */
export async function DELETE(request) {
  const unavailable = await demoDenied('ONLINE_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = deleteSchema.safeParse(body);

    if (!parsed.success) return failure('Invalid order id', 400);
    

    const existingOrder = await prisma.order.findFirst({
      where: withDemoRestaurantWhere({ id: parsed.data.id }),
      select: { id: true },
    });
    if (!existingOrder) return failure('Order not found', 404);

    await demoWrite(request, 'ONLINE_ORDERING', async (prisma) => {
      await prisma.orderItem.deleteMany({ where: withDemoRestaurantWhere({ orderId: parsed.data.id }) });
      await prisma.order.deleteMany({ where: withDemoRestaurantWhere({ id: parsed.data.id }) });
    });

    return success({});
  } catch (error) {
    return handleApiError(error);
  }
}
