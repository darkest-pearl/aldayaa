import { notFound } from 'next/navigation';
import { demoModules } from './entitlements';

export async function requireDemoPage(key) {
  if (!(await demoModules()).has(key)) notFound();
}
