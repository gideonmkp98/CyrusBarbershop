import { getOpeningHoursAndClosures } from '$lib/server/shop-info';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async () => {
  try {
    const { hours, closures } = await getOpeningHoursAndClosures();
    return {
      openingHours: hours,
      closures
    };
  } catch (err) {
    console.warn('[SSR] Failed to load opening hours in layout:', err);
    return {
      openingHours: [],
      closures: []
    };
  }
};
