import { requireOperatorPage } from '../../../../lib/operator-page';
import CommercialConsole from './CommercialConsole';

export const metadata = { title: 'Packages and access | Platform Admin' };

export default async function PackagesPage() {
  await requireOperatorPage('catalog');
  return <CommercialConsole />;
}
