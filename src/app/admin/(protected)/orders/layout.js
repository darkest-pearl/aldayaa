import { requireDemoPage } from '../../../../lib/demo-page';

export default async function ModuleLayout({ children }) {
  await requireDemoPage('ONLINE_ORDERING');
  return children;
}
