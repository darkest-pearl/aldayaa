import { sandbox } from './payment-boundary.js';
import { graph, usable } from './module-policy.js';
import { normalizeEnabledFeatures } from './features.js';
export async function effectiveModules(db, restaurantId) {
  const boundary = sandbox();
  const demo = restaurantId === 'demo-restaurant';
  const rows = await db.$queryRaw`SELECT m.*, g."moduleKey" IS NOT NULL AS granted,
    p."enabledFeatures" AS preferences
    FROM "CommercialModule" m
    LEFT JOIN "RestaurantProfile" p ON p."restaurantId"=${restaurantId}
    LEFT JOIN "ModuleGrant" g ON g."restaurantId"=${restaurantId} AND g."moduleKey"=m.key
      AND (g.source NOT IN ('SANDBOX','RENEWAL') OR EXISTS (SELECT 1 FROM "PaymentSandbox" s WHERE s.id=${boundary?.id || ''}
        AND s.merchant=${boundary?.merchant || ''} AND s."databaseName"=current_database() AND s."databaseName"=${boundary?.databaseName || ''}))
      AND g.state='ACTIVE' AND (g.source='DEMO')=${demo}
      AND g."startsAt" <= statement_timestamp()
      AND (g."expiresAt" IS NULL OR g."expiresAt" > statement_timestamp())`;
  const raw = rows[0]?.preferences;
  let prefs;
  try {
    prefs = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return new Set();
  }
  if (!Array.isArray(prefs)) return new Set();
  return usable(
    graph(rows, demo),
    new Set(rows.filter((r) => r.granted).map((r) => r.key)),
    new Set(normalizeEnabledFeatures(prefs))
  );
}
