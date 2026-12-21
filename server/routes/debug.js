import { AppError } from '../errors.js';

export default async function debugRoutes(app) {
  app.get('/api/debug/env', async (request) => {
    if (request.user.role !== 'admin') throw new AppError(403, 'area_denied', 'Admin only.');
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
    };
  });
}