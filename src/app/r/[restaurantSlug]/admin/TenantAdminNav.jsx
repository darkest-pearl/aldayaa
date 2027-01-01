import {Copy} from '../../../../components/Language';
import { operationAllowed } from '../../../../lib/module-policy';
import StaffLogout from './StaffLogout';
import Link from 'next/link';
import { isRestaurantStaffWriteRole } from '../../../../lib/restaurant-staff-access';



export default function TenantAdminNav({ restaurantSlug, active = 'overview', staff }) {
  const links = [
    { key:'agents',label:'Digital workforce',href:`/r/${restaurantSlug}/admin/agents` },
    { key:'assistant',label:'Assistant',href:`/r/${restaurantSlug}/admin/assistant` },
    { key:'finance',label:'Finance',href:`/r/${restaurantSlug}/admin/finance` },
    { key:'workforce',label:'Workforce',href:`/r/${restaurantSlug}/admin/workforce` },
    { key:'service',label:'Service',href:`/r/${restaurantSlug}/admin/service` },
    { key: 'overview', label: 'Overview', href: `/r/${restaurantSlug}/admin` },
    { key: 'menu', label: 'Menu', href: `/r/${restaurantSlug}/admin/menu` },
    { key: 'gallery', label: 'Gallery', href: `/r/${restaurantSlug}/admin/gallery` },
    { key: 'settings', label: 'Settings', href: `/r/${restaurantSlug}/admin/settings` },
    { key: 'staff', label: 'Staff', href: `/r/${restaurantSlug}/admin/staff` },
    { key: 'reservations', label: 'Reservations', href: `/r/${restaurantSlug}/admin/reservations` },
    { key: 'tables', label: 'Tables', href: `/r/${restaurantSlug}/admin/tables` },
    { key: 'orders', label: 'Orders', href: `/r/${restaurantSlug}/admin/orders` },
    { key: 'kitchen', label: 'Kitchen', href: `/r/${restaurantSlug}/admin/kitchen` },
    { key: 'inventory', label: 'Inventory', href: `/r/${restaurantSlug}/admin/inventory` },
    { key: 'recipes', label: 'Recipes', href: `/r/${restaurantSlug}/admin/recipes` },
    { key: 'suppliers', label: 'Suppliers', href: `/r/${restaurantSlug}/admin/suppliers` },
    { key: 'purchase-requests', label: 'Purchase Requests', href: `/r/${restaurantSlug}/admin/purchase-requests` },
    { key: 'purchase-invoices', label: 'Purchase Invoices', href: `/r/${restaurantSlug}/admin/purchase-invoices` },
    { key: 'payment-settings', label: 'Payment Settings', href: `/r/${restaurantSlug}/admin/payment-settings` },
    { key: 'reports', label: 'Reports', href: `/r/${restaurantSlug}/admin/reports` },
    ...(staff && isRestaurantStaffWriteRole(staff.role)
      ? [
          { key: 'payment-provider-events', label: 'Payment Events', href: `/r/${restaurantSlug}/admin/payment-provider-events` },
          { key: 'audit-logs', label: 'Audit Logs', href: `/r/${restaurantSlug}/admin/audit-logs` },
        ]
      : []),
  ];

  return (
    <header className="border-b border-white/10 bg-[#10241f] px-4 py-4 text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 [overflow-wrap:anywhere]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-normal text-emerald-300"><Copy>Restaurant staff admin</Copy></p>
          <h1 className="mt-1 text-white text-2xl font-semibold">{restaurantSlug}</h1>
          {staff ? (
            <p className="mt-1 text-sm text-white/65">
              {staff.email} - {staff.role}
            </p>
          ) : null}
        </div>
        {staff?.readOnly && <p role="status" className="text-sm text-amber-200">Restaurant paused. Owner access is read-only.</p>}
        <nav className="flex flex-nowrap gap-1 overflow-x-auto pb-2 whitespace-nowrap md:flex-wrap">
          {links.filter(link => (link.key==='agents'&&staff.standalone)||operationAllowed(link.key, staff.modules, staff.role, false,staff.permissions)).map((link) => (
            <Link
              key={link.key}
              href={link.href} aria-current={active===link.key?'page':undefined}
              className={
                active === link.key
                  ? 'rounded-md bg-white px-3 py-2 text-sm font-semibold text-neutral-950'
                  : 'rounded-md  px-3 py-2 text-sm font-semibold text-white/80 transition hover:border-white/30 hover:text-white'
              }
            >
              <Copy>{link.label}</Copy>
            </Link>
          ))}
          <StaffLogout restaurantSlug={restaurantSlug} />
        </nav>
      </div>

    </header>
  );
}
