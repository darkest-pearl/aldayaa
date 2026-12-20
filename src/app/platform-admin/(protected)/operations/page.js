import { requireOperatorPage } from '../../../../lib/operator-page';
import Operations from '../../components/Operations';
export default async function Page(){
  await requireOperatorPage('policy');
  return <Operations view="TERMS"/>;
}
