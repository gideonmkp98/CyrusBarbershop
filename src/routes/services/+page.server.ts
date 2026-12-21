import { getActiveServices } from '$lib/server/shop-info';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const result = await getActiveServices();
  return { services: result };
};
