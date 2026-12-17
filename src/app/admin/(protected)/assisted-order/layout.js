import { requireDemoPage } from '../../../../lib/demo-page';

export default async function ModuleLayout({ children }) {
  await requireDemoPage('WAITER_ASSISTED_ORDERING');
  return children;
}
