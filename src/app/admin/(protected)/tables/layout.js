import { requireDemoPage } from '../../../../lib/demo-page';

export default async function ModuleLayout({ children }) {
  await requireDemoPage('TABLE_QR_ORDERING');
  return children;
}
