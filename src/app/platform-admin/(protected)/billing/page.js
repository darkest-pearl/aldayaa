import { requireOperatorPage } from '../../../../lib/operator-page';
import Billing from '../../components/Billing';
export default async function Page(){
  await requireOperatorPage('billing');
  return <Billing/>;
}
