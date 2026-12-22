jest.mock('../lib/supabase', () => ({ adminClient: () => ({}) }));
jest.mock('../lib/intake', () => ({ handlePush: jest.fn() }));
import { POST } from '../app/api/gmail/push/route';
import { handlePush } from '../lib/intake';

const push = (token = 's') => new Request(`https://x/api/gmail/push?token=${token}`, {
  method: 'POST',
  body: JSON.stringify({ message: { data: Buffer.from('{"emailAddress":"me@x.com","historyId":"5"}').toString('base64') } }),
});

beforeAll(() => { process.env.CRON_SECRET = 's'; });

test('a failed push is acked so Pub/Sub does not redeliver it', async () => {
  (handlePush as jest.Mock).mockRejectedValueOnce(new Error('database down'));
  expect((await POST(push())).status).toBe(204);
});

test('a wrong token is acked but nothing is processed', async () => {
  (handlePush as jest.Mock).mockClear();
  expect((await POST(push('nope'))).status).toBe(204);
  expect(handlePush).not.toHaveBeenCalled();
});
