import {previewSnapshot} from '../../../../../../lib/ticket-stock';
import { demoDenied } from '../../../../../../lib/entitlements';
export const dynamic = "force-dynamic";
import { requireAdmin } from '../../../../../../lib/auth';
import { failure, handleApiError, success } from '../../../../../../lib/api-response';
import { FEATURE_KEYS } from '../../../../../../lib/features';
import { requireFeatureEnabled } from '../../../../../../lib/module-access';
import { prisma } from '../../../../../../lib/prisma';
import { getRestaurantProfile } from '../../../../../../lib/restaurant-profile';
import { calculateRecipeConsumptionForOrder } from '../../../../../../lib/recipes';
import { getDemoRestaurantFilter, withDemoRestaurantWhere } from '../../../../../../lib/restaurants';

export async function GET(request, { params: pendingParams }) {
  const unavailable = await demoDenied('RECIPE_CONSUMPTION');
  if (unavailable) return unavailable;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const profile = await getRestaurantProfile({ fallbackOnError: false });
    requireFeatureEnabled(profile, FEATURE_KEYS.RECIPE_CONSUMPTION);

    const order = await prisma.order.findFirst({
      where: withDemoRestaurantWhere({ id: params.id }),
      include: {
        items: { where: getDemoRestaurantFilter() },
        recipeConsumptions: {
          where: getDemoRestaurantFilter(),
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!order) {
      return failure('Order not found', 404);
    }

    if(order.totalMinor!=null){
      const inventory=await prisma.inventoryItem.findMany({
        where:withDemoRestaurantWhere({id:{in:order.recipeSnapshot.map(line=>line.id)}}),
        select:{id:true,name:true,unit:true,currentStock:true,isActive:true}
      });
      return success({
        order:{id:order.id,reference:order.reference,name:order.name,createdAt:order.createdAt,status:order.status},
        consumption:previewSnapshot(order,new Map(inventory.map(item=>[item.id,item]))),
        appliedConsumption:order.recipeConsumptions?.[0]||null
      });
    }
    const menuItemIds = [
      ...new Set((order.items || []).map((item) => item.menuItemId || item.itemId).filter(Boolean)),
    ];

    const recipeIngredients = menuItemIds.length
      ? await prisma.menuItemIngredient.findMany({
          where: withDemoRestaurantWhere({ menuItemId: { in: menuItemIds } }),
          include: { inventoryItem: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    const ingredientsByMenuItemId = new Map();
    for (const ingredient of recipeIngredients) {
      const current = ingredientsByMenuItemId.get(ingredient.menuItemId) || [];
      current.push(ingredient);
      ingredientsByMenuItemId.set(ingredient.menuItemId, current);
    }

    const orderWithRecipeIngredients = {
      ...order,
      items: (order.items || []).map((item) => {
        const menuItemId = item.menuItemId || item.itemId;
        return {
          ...item,
          recipeIngredients: menuItemId ? ingredientsByMenuItemId.get(menuItemId) || [] : [],
        };
      }),
    };

    return success({
      order: {
        id: order.id,
        reference: order.reference,
        name: order.name,
        createdAt: order.createdAt,
      },
      consumption: calculateRecipeConsumptionForOrder(orderWithRecipeIngredients),
      appliedConsumption: order.recipeConsumptions?.[0] || null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
