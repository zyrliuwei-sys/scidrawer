import { createFileRoute } from '@tanstack/react-router';

import { getAuth } from '@/core/auth';
import { getImageGenerationAccess } from '@/modules/ai-tasks/service';
import { calculateImageCreditCost } from '@/lib/image-credit-cost';
import { STANDARD_IMAGE_WAIT_MS } from '@/lib/image-generation-queue';
import { respData, respErr } from '@/lib/resp';

/**
 * The welcome image uses the standard lane; purchased credits use priority.
 */
async function GET({ request }: { request: Request }) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return respErr('Unauthorized');

    const { balance, welcomeAvailable } = await getImageGenerationAccess(
      session.user.id
    );
    return respData({
      welcomeUsed: !welcomeAvailable,
      welcomeAvailable,
      freeGenerationEnabled: true,
      standardWaitSeconds: STANDARD_IMAGE_WAIT_MS / 1000,
      balance,
      paywallDue:
        !welcomeAvailable &&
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
