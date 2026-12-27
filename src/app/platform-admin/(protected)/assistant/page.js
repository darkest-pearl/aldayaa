import { requireOperatorPage } from '../../../../lib/operator-page';
import AssistantOps from '../../components/AssistantOps';
export default async function Page() {
  await requireOperatorPage('control');
  return <AssistantOps />;
}
