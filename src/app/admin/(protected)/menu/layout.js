import { requireDemoPage } from '../../../../lib/demo-page';

export default async function ModuleLayout({ children }) {
  await requireDemoPage('MENU');
  return children;
}
