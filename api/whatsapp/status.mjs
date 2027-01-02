import { configurationStatus, staffToken, reply } from '../../lib/whatsapp.mjs';

export async function GET(request) {
  if (!await staffToken(request)) return reply({ error: 'Staff sign-in required.' }, 401);
  return reply(configurationStatus());
}
