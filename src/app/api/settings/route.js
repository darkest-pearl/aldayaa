import { demoDenied } from '../../../lib/entitlements';
export const dynamic = "force-dynamic";
import { handleApiError, success } from '../../../lib/api-response';
import { getDisplayHours, getRestaurantSettings } from '../../../lib/restaurant-settings';

export async function GET() {
  const unavailable = await demoDenied('WEBSITE');
  if (unavailable) return unavailable;
  try {
    const settings = await getRestaurantSettings();
    const displayHours = getDisplayHours(settings);

    return success({
      settings: {
        displayHours,
        workingHoursByDay: settings.workingHoursByDay,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}