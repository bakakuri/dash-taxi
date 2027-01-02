import { route } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { tick } from '@/lib/dispatch';
import { attention } from '@/lib/attention';

// ადმინის Android აპისთვის. აპი აცნობებს ახალ key-ს და აქრობს გამქრალს.
export const GET = route(async ({ req }) => {
  const staff = await requireStaff(req);
  await tick();
  return { items: await attention(staff.role, { session: staff.token_hash, hours: 24 }) };
});
