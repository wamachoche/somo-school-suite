import { AppError, bad } from '../errors.js';
import { isCloudflareConfigured, getCloudflareModel, chat } from '../cloudflare.js';

export default async function aiRoutes(app) {
  app.get('/api/ai/status', async () => ({
    configured: isCloudflareConfigured(),
    model: getCloudflareModel(),
  }));

  app.post('/api/ai/chat', async (request) => {
    const body = request.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const single = body.message ? [{ role: 'user', content: String(body.message) }] : [];
    const list = messages.length ? messages : single;
    if (!list.length) bad('Enter a message.');
    if (!isCloudflareConfigured()) {
      throw new AppError(503, 'ai_not_configured', 'Cloudflare AI is not configured. Set CF_ACCOUNT_ID and CF_API_TOKEN.');
    }
    // Keep only the last 20 messages to bound cost.
    const trimmed = list.slice(-20);
    const result = await chat(trimmed);
    if (result.error) {
      throw new AppError(502, 'ai_failed', result.error.message || 'The AI request failed.');
    }
    return { reply: result.reply, model: getCloudflareModel() };
  });
}