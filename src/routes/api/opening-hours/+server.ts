import { getOpeningHoursAndClosures } from '$lib/server/shop-info';
import type { RequestHandler } from './$types';

// GET: Load all opening hours and upcoming shop closures (public endpoint)
export const GET: RequestHandler = async () => {
  const data = await getOpeningHoursAndClosures();

  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300'
    }
  });
};
