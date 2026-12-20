import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdminFromRequest } from '../../../../lib/auth';

export default async function LoginLayout({ children }) {
  if (await getAdminFromRequest(await cookies())) redirect('/admin/dashboard');
  return children;
}
