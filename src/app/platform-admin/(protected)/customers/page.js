import { requireOperatorPage } from '../../../../lib/operator-page';
import Operations from '../../components/Operations';
export default async function Page(){
  await requireOperatorPage('customers');
  return <Operations view="customers"/>;
}
