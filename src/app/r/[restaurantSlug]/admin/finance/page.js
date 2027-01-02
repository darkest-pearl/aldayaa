import { Department } from '../../../../../components/AgentCenter';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import { financialAccess } from '../../../../../lib/module-policy';
import TenantAdminNav from '../TenantAdminNav';
import CustomerBooks from '../../../../../components/CustomerBooks';
import Board from './Board';
export default async function Finance({ params }) {
  const { restaurantSlug } = await params;
  let staff;
  try {
    staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug, { page: 'finance' });
  } catch {
    redirect('/r/' + restaurantSlug + '/admin');
  }
  const sections = financialAccess(staff.modules, staff.role, staff.permissions);
  return (
    <main className="min-h-screen bg-stone-100 text-emerald-950">
      <div className="print:hidden">
        <TenantAdminNav staff={staff} restaurantSlug={restaurantSlug} active="finance" />
      </div>
      <Department slug={restaurantSlug}/>
      <Board slug={restaurantSlug} sections={sections} />
      {sections.includes('TAX_ADMIN')&&(sections.includes('FINANCE_PREPARE')||sections.includes('FINANCE_APPROVE'))&&<CustomerBooks slug={restaurantSlug}/>}
    </main>
  );
}
