import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import PlatformAdminShell from '../components/PlatformAdminShell.jsx';
import { getOperator } from '../../../lib/auth';

export default async function ProtectedPlatformAdminLayout({ children }) {
  const admin = await getOperator(await cookies(),undefined,'customers');

  if (!admin) {
    redirect('/admin/login');
  }

  if (admin.role !== 'ADMIN') {
    redirect('/admin/dashboard');
  }

  return <PlatformAdminShell admin={admin}>{children}</PlatformAdminShell>;
}
