import { route } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { classRules } from '@/lib/classrules';

export const dynamic = 'force-dynamic';
// კატეგორიების წესები (საჯარო): ფორმა მძღოლს წინასწარ აჩვენებს, რომელში გადის.
export const GET = route(async () => classRules(await getSettings()));
