import { q } from '@/lib/db';
import { route, rateLimit, clientIp, fail } from '@/lib/http';
import { checkPassword, startSession } from '@/lib/auth';
import { phone } from '@/lib/validate';

export const POST = route(async ({ req, body }) => {
  const tel = phone(body.phone);
  rateLimit(`login:${clientIp(req)}`, 100, 15 * 60_000);
  // მკაცრი ლიმიტი წყვილზეა: მძღოლის ნომერი მგზავრებმა იციან და სხვამ არ უნდა ჩაუკეტოს შესვლა.
  rateLimit(`login:${tel}:${clientIp(req)}`, 8, 15 * 60_000);
  rateLimit(`login:${tel}`, 40, 15 * 60_000);
  const [d] = await q('SELECT id,password FROM drivers WHERE phone=$1', [tel]);
  if (!d || !(await checkPassword(String(body.password ?? ''), d.password))) fail(401, 'ნომერი ან პაროლი არასწორია');
  return startSession('driver', d.id);
});
