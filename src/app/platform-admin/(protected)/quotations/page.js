import { requireOperatorPage } from '../../../../lib/operator-page';
import Console from './Console';
export const metadata = { title: 'Commercial quotations' };
export default async function Quotations({ searchParams }) {
  await requireOperatorPage('quotes');
  const { lead } = await searchParams;
  return <Console leadId={typeof lead === 'string' ? lead : ''} />;
}
