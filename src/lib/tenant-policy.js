// Feature flags describe enabled modules. They never establish authorization.
export function publicRestaurant(restaurant) {
  if (!restaurant) return false;
  if (restaurant.id === 'demo-restaurant' || restaurant.slug === 'demo-restaurant') {
    return restaurant.id === 'demo-restaurant' && restaurant.slug === 'demo-restaurant' &&
      ['ACTIVE', 'DEMO'].includes(restaurant.status);
  }
  return restaurant.status === 'ACTIVE';
}

export function staffAccess(status, role, write = false) {
  if (status === 'PAUSED') return role === 'OWNER' && !write;
  return status === 'ACTIVE' && (role === 'OWNER' || role === 'MANAGER' || role==='OPERATOR' || (!write && role === 'SUPPORT'));
}
