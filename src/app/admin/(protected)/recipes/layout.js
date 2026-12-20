import { requireDemoPage } from '../../../../lib/demo-page';

export default async function ModuleLayout({ children }) {
  await requireDemoPage('RECIPE_CONSUMPTION');
  return children;
}
