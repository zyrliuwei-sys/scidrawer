import { createFileRoute } from '@tanstack/react-router';

import { getAuth } from '@/core/auth';
import { getBalance } from '@/modules/credits/service';
import { calculateImageCreditCost } from '@/lib/image-credit-cost';
import { respData, respErr } from '@/lib/resp';

/**
 * Keep the existing URL compatible with cached clients. All image generation
 * now requires paid credits, including a user's very first image.
 */
async function GET({ request }: { request: Request }) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return respErr('Unauthorized');

    const balance = await getBalance(session.user.id, { paidOnly: true });
    return respData({
      welcomeUsed: true,
      freeGenerationEnabled: false,
      balance,
      paywallDue:
        balance <
        calculateImageCreditCost({
          resolution: '1K',
          quality: 'low',
          referenceCount: 0,
          count: 1,
        }),
    });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export const Route = createFileRoute('/api/ai/images/welcome-status')({
  server: { handlers: { GET } },
});
