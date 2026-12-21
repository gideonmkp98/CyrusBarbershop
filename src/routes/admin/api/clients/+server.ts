import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import {
  ClientError,
  createClient,
  deleteClient,
  getClientDetail,
  listClientsWithStats,
  searchClientsAutocomplete,
  updateClient
} from '$lib/server/clients';
import { clientCreateSchema, clientUpdateSchema } from '$lib/utils/validation';
import { DEFAULT_CLIENTS_PAGE_SIZE } from '$lib/utils/pagination';
import type { RequestHandler } from './$types';

function canManageClients(role?: string | null): boolean {
  return role === 'owner' || role === 'manager';
}

function parsePositiveId(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.user) {
    return json({ error: 'Niet ingelogd' }, { status: 401 });
  }

  try {
    const idParam = url.searchParams.get('id');
    if (idParam !== null) {
      const clientId = parsePositiveId(idParam);
      if (!clientId) {
        return json({ error: 'Ongeldig klant-ID' }, { status: 400 });
      }
      const detail = await getClientDetail(db, locals.user, clientId);
      return json(detail);
    }

    const mode = url.searchParams.get('mode');
    const query = url.searchParams.get('q') ?? '';
    if (mode === 'autocomplete') {
      const parsedLimit = Number.parseInt(url.searchParams.get('limit') || '8', 10);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 20) : 8;
      const results = await searchClientsAutocomplete(db, query, limit);
      return json({ clients: results });
    }

    const limitParam = url.searchParams.get('limit');
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : DEFAULT_CLIENTS_PAGE_SIZE;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 100)
      : DEFAULT_CLIENTS_PAGE_SIZE;

    const offsetParam = url.searchParams.get('offset');
    let offset = 0;
    if (offsetParam !== null) {
      const parsedOffset = Number.parseInt(offsetParam, 10);
      offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;
    } else {
      const pageParam = url.searchParams.get('page');
      if (pageParam !== null) {
        const parsedPage = Number.parseInt(pageParam, 10);
        if (Number.isFinite(parsedPage) && parsedPage >= 1) {
          offset = (parsedPage - 1) * limit;
        }
      }
    }

    const list = await listClientsWithStats(db, locals.user, { query, limit, offset });
    return json(list);
  } catch (error) {
    if (error instanceof ClientError) {
      return json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('Fout bij ophalen klanten:', error);
    return json({ error: 'Er is iets misgegaan bij het ophalen van klanten' }, { status: 500 });
  }
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) {
    return json({ error: 'Niet ingelogd' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  }

  const parsed = clientCreateSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message || 'Validatie mislukt', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const client = await createClient(db, parsed.data);
    return json({ success: true, client }, { status: 201 });
  } catch (error) {
    if (error instanceof ClientError) {
      return json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('Fout bij aanmaken klant:', error);
    return json({ error: 'Er is iets misgegaan bij het aanmaken van de klant' }, { status: 500 });
  }
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) {
    return json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  if (!canManageClients(locals.user.role)) {
    return json({ error: 'Alleen owner en manager kunnen klantgegevens bewerken' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  }

  const raw = body as Record<string, unknown>;
  const parsed = clientUpdateSchema.safeParse({
    ...raw,
    id: parsePositiveId(raw?.id) ?? raw?.id
  });
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message || 'Validatie mislukt', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const { id, ...fields } = parsed.data;
    const client = await updateClient(db, id, fields);
    return json({ success: true, client });
  } catch (error) {
    if (error instanceof ClientError) {
      return json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('Fout bij bijwerken klant:', error);
    return json({ error: 'Er is iets misgegaan bij het bijwerken van de klant' }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) {
    return json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  if (!canManageClients(locals.user.role)) {
    return json({ error: 'Alleen owner en manager kunnen klanten verwijderen' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  }

  const clientId = parsePositiveId((body as Record<string, unknown>)?.id);
  if (!clientId) {
    return json({ error: 'Ongeldig klant-ID' }, { status: 400 });
  }

  try {
    await deleteClient(db, clientId);
    return json({ success: true });
  } catch (error) {
    if (error instanceof ClientError) {
      return json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('Fout bij verwijderen klant:', error);
    return json({ error: 'Er is iets misgegaan bij het verwijderen van de klant' }, { status: 500 });
  }
};
