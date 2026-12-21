import { AppError } from '../errors.js';

export default async function debugRoutes(app) {
  app.get('/api/debug/env', async (request) => {
    if (request.user.role !== 'admin') throw new AppError(403, 'area_denied', 'Admin only.');
    const allKeys = Object.keys(process.env).sort();
    const relevant = allKeys.filter((k) => /mpesa|africastalk|at_|consumer|passkey|shortcode|callback|api_key/i.test(k));
    return {
      mpesa: {
        MPESA_CONSUMER_KEY: Boolean(process.env.MPESA_CONSUMER_KEY),
        MPESA_CONSUMER_SECRET: Boolean(process.env.MPESA_CONSUMER_SECRET),
        MPESA_PASSKEY: Boolean(process.env.MPESA_PASSKEY),
        MPESA_SHORTCODE: Boolean(process.env.MPESA_SHORTCODE),
        MPESA_CALLBACK_URL: Boolean(process.env.MPESA_CALLBACK_URL),
        MPESA_ENV: process.env.MPESA_ENV || 'sandbox',
      },
      sms: {
        AT_USERNAME: Boolean(process.env.AT_USERNAME),
        AT_API_KEY: Boolean(process.env.AT_API_KEY),
      },
      // Show which env keys exist that look related (names only, no values).
      relatedKeys: relevant,
      totalEnvKeys: allKeys.length,
      // Lengths of the two missing values if present under any case variant.
      secretLengths: {
        MPESA_CONSUMER_SECRET: (process.env.MPESA_CONSUMER_SECRET || '').length,
        'mpesa_consumer_secret': (process.env.mpesa_consumer_secret || '').length,
        AT_API_KEY: (process.env.AT_API_KEY || '').length,
        'at_api_key': (process.env.at_api_key || '').length,
      },
    };
  });
}