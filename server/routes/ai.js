import { AppError } from '../errors.js';
import { isCloudflareConfigured, getCloudflareModel, chat } from '../cloudflare.js';
import { assertStaffRole, cleanAiMessages } from '../safety.js';

export default async function aiRoutes(app) {
  // Each call costs money, so the limit is per person and low.
  const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  app.get('/api/ai/status', async () => ({
    configured: isCloudflareConfigured(),
    model: getCloudflareModel(),
  }));

  app.post('/api/ai/chat', limited, async (request) => {
    // Learners and parents do not get the assistant. It would let anyone with
    // a login spend the school's AI budget.
    assertStaffRole(request.user.role, 'The assistant is for school staff.');
    const body = request.body || {};
    const raw = Array.isArray(body.messages)
      ? body.messages
      : body.message
        ? [{ role: 'user', content: body.message }]
        : [];
    const messages = cleanAiMessages(raw);
    if (!isCloudflareConfigured()) {
      throw new AppError(503, 'ai_not_configured', 'Cloudflare AI is not configured. Set CF_ACCOUNT_ID and CF_API_TOKEN.');
    }
    const result = await chat(messages);
    if (result.error) {
      throw new AppError(502, 'ai_failed', result.error.message || 'The AI request failed.');
    }
    return { reply: result.reply, model: getCloudflareModel() };
  });
}
