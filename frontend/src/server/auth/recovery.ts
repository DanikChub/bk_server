import 'server-only';
import { createHash, randomInt } from 'node:crypto';
import { one, type Executor, type Row } from '../db';
import { assert } from '../errors';
import { enqueue } from '../jobs/queue';
import { emailConfigured } from '../integrations/email';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export async function emailMfa(db: Executor, user: Row, code?: string) {
  if (code) {
    const token = await one(
      `DELETE FROM "NextRecoveryTokens"
       WHERE "TokenHash"=$1 AND "UserId"=$2 AND "Purpose"='email-mfa'
         AND "ExpiresAt">now() AND "SecurityStamp" IS NOT DISTINCT FROM $3
       RETURNING "UserId"`,
      [hash(String(user.Id) + ':email-mfa:' + code), user.Id, user.SecurityStamp],
      db,
    );
    return Boolean(token);
  }

  assert(
    emailConfigured() &&
      user.EmailConfirmed &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(user.Email ?? '')),
    409,
    'Способ подтверждения входа по почте не настроен',
  );
  const otp = String(randomInt(100_000, 1_000_000));
  await db.query(
    `DELETE FROM "NextRecoveryTokens" WHERE "UserId"=$1 AND "Purpose"='email-mfa'`,
    [user.Id],
  );
  await db.query(
    `INSERT INTO "NextRecoveryTokens"("TokenHash","UserId","Purpose","SecurityStamp","ExpiresAt")
     VALUES($1,$2,'email-mfa',$3,now()+interval '5 minutes')`,
    [hash(String(user.Id) + ':email-mfa:' + otp), user.Id, user.SecurityStamp],
  );
  await enqueue(db, 'email.send', {
    to: user.Email,
    subject: 'Код входа — ИПС Консалтинг',
    text: `Ваш код входа: ${otp}. Действителен 5 минут. Никому не сообщайте код.`,
  });
  return false;
}
