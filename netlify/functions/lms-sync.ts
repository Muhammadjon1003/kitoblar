import type { Config } from '@netlify/functions';
import { syncLmsToDatabase } from '../../src/lmsService';

export default async function handler() {
  try {
    const result = await syncLmsToDatabase();
    console.log('[LMS Hourly Sync OK]:', result);
    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    console.error('[LMS Hourly Sync Error]:', err.message);
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

export const config: Config = {
  schedule: '0 * * * *', // Runs every hour on the hour
};
