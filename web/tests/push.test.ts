jest.mock('../lib/supabase', () => ({ adminClient: () => ({}) }));
jest.mock('../lib/intake', () => ({ handlePush: jest.fn() }));
import { POST } from '../app/api/gmail/push/route';
import { handlePush } from '../lib/intake';
import { ReauthError } from '../lib/google';

const push = () => new Request('https://x/api/gmail/push?token=s', {
  method: 'POST',
  body: JSON.stringify({ message: { data: Buffer.from('{"emailAddress":"me@x.com","historyId":"5"}').toString('base64') } }),
});

beforeAll(() => { process.env.CRON_SECRET = 's'; });

test('expired Google login is acked so Pub/Sub stops retrying', async () => {
  (handlePush as jest.Mock).mockRejectedValueOnce(new ReauthError('Refresh token revoked or expired'));
  expect((await POST(push())).status).toBe(204);
});

test('other failures still ask Pub/Sub to retry', async () => {
  (handlePush as jest.Mock).mockRejectedValueOnce(new Error('database down'));
  expect((await POST(push())).status).toBe(500);
});
