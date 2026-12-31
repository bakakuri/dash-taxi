import { route } from '@/lib/http';
import { requireDriver } from '@/lib/auth';
import { earnings } from '@/lib/earnings';

export const GET = route(async ({ req, query }) => earnings((await requireDriver(req)).id, query.get('by')));
