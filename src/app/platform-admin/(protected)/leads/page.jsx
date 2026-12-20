import { requireOperatorPage } from '../../../../lib/operator-page';
import GatewayLeadsClient from './GatewayLeadsClient';

export const metadata = { title: 'Gateway Leads | Platform Admin' };

export default async function PlatformGatewayLeadsPage() {
  await requireOperatorPage('sales');
  return <GatewayLeadsClient />;
}
