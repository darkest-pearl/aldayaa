import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import { workforceAccess } from '../../../../../lib/module-policy';
import TenantAdminNav from '../TenantAdminNav';
import PeopleDesk from '../../../../../components/AgentPeople';
import Board from './Board';
export default async function Workforce({ params }) {
  const { restaurantSlug } = await params;
  let staff;
  try {
    staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug, { page: 'workforce' });
  } catch {
    redirect('/r/' + restaurantSlug + '/admin');
  }
  const sections = workforceAccess(staff.modules, staff.role, staff.permissions);
  return (
    <main className="min-h-screen bg-stone-100 text-emerald-950">
      <div className="print:hidden">
        <TenantAdminNav staff={staff} restaurantSlug={restaurantSlug} active="workforce" />
      </div>
      <div className="print:hidden"><PeopleDesk slug={restaurantSlug}/></div>
      <Board
        slug={restaurantSlug}
        sections={sections}
        owner={staff.role === 'OWNER'}
        attendance={staff.modules.has('ATTENDANCE')}
        payroll={staff.modules.has('PAYROLL')}
      />
    </main>
  );
}
