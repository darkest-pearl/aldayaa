import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getOperator } from './auth';

export async function requireOperatorPage(permission) {
  const actor = await getOperator(await cookies(), undefined, permission);
  if (!actor) redirect('/platform-admin');
  return actor;
}
