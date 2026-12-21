import { getActiveServices } from '$lib/server/shop-info';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  try {
    const services = await getActiveServices();
    return { services };
  } catch (err) {
    console.warn('[SSR] Failed to load services on homepage:', err);
    return { services: [] };
  }
};
