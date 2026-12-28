import { requireOperatorPage } from '../../../../lib/operator-page';
import AgentCenter from '../../../../components/AgentCenter';
export default async function Page() {
  await requireOperatorPage('control');
  return <AgentCenter />;
}
