import 'server-only';
import { graph, invalid, validateSet } from './module-policy';
import { bounded, displayMinor, minor } from './money';
import { prisma } from './prisma';

const fees = ['setup', 'monthly', 'annual'];

function prices(input, currency) {
  return Object.fromEntries(fees.map(fee => {
    if (typeof input?.[fee] !== 'string') invalid('Enter a decimal amount for each fee');
    return [fee, minor(input[fee], currency)];
  }));
}
export function decimalPrices(row, currency = row.currency) {
  return Object.fromEntries(fees.map(fee => [fee, displayMinor(row[fee], currency)]));
}
export function packageData(body, catalog) {
  const { name, description, currency, included, options, available, published } = body;
  if (published && !available) invalid('Only available packages can be published');
  validateSet(catalog, included);
  const keys = Object.keys(options);
  validateSet(catalog, [...included, ...keys]);
  const extras = Object.fromEntries(keys.map(key => [key, decimalPrices(prices(options[key], currency), currency)]));
  const base = prices(body, currency);
  for (const fee of fees) bounded(keys.reduce((sum, key) => sum + minor(extras[key][fee], currency), base[fee]));
  return { name, description, currency, included, options: extras, available, published, ...base };
}
export function present(version) {
  const { id, name, description, currency, included, options, published, available, number, packageId } = version;
  return { id, name, description, currency, included, options, published, available, number, packageId, ...decimalPrices(version) };
}
export async function publishedCatalog() {
  const catalog = graph(await prisma.commercialModule.findMany());
  const records = await prisma.$queryRaw`SELECT v.* FROM "CommercialPackage" p JOIN "PackageVersion" v
    ON p.id=v."packageId" AND p.revision=v.number
    WHERE NOT p.archived AND v.available AND v.published ORDER BY p."updatedAt" DESC,p.id LIMIT 50`;
  const packages = [];
  for (const v of records) {
    try { packageData(present(v), catalog); }
    catch { continue; } // A retired prerequisite also withdraws its dependent offers.
    packages.push(present(v));
  }
  return { packages, modules: [...catalog.values()] };
}
export async function estimate(tx, versionId, extras) {
  const [row] = await tx.$queryRaw`SELECT v.* FROM "CommercialPackage" p JOIN "PackageVersion" v
    ON p.id=v."packageId" AND p.revision=v.number
    WHERE v.id=${versionId} AND NOT p.archived AND v.available AND v.published FOR SHARE OF p`;
  if (!row) invalid('Package changed. Refresh the catalog.');
  const catalog = graph(await tx.commercialModule.findMany());
  packageData(present(row), catalog);
  const selected = [...row.included, ...extras];
  validateSet(catalog, selected);
  const totals = Object.fromEntries(fees.map(fee => [fee, row[fee]]));
  for (const key of extras) {
    if (!Object.hasOwn(row.options, key)) invalid('Option unavailable');
    for (const fee of fees) totals[fee] = bounded(totals[fee] + minor(row.options[key][fee], row.currency));
  }
  return {
    packageVersionId: row.id, requestedModules: selected,
    indicativePricing: { name: row.name, version: row.number, currency: row.currency, ...decimalPrices(totals, row.currency) },
  };
}
