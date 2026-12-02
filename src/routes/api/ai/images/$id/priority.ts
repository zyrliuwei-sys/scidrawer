import { createFileRoute } from '@tanstack/react-router';

import { getAuth } from '@/core/auth';
import { findTask, requestImagePriority } from '@/modules/ai-tasks/service';
import { respData, respErr } from '@/lib/resp';

async function POST({
  request,
  params,
}: {
  request: Request;
  params: { id: string };
}) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session?.user) return respErr('Unauthorized', { status: 401 });
    const task = await findTask(params.id);
    if (
      !task ||
      task.userId !== session.user.id ||
      task.mediaType !== 'image' ||
      task.provider !== 'evolink'
    ) {
      return respErr('Image task not found', { status: 404 });
    }
    return respData(await requestImagePriority(task));
  } catch (error) {
    return respErr(
      error instanceof Error ? error.message : 'Unable to request priority'
    );
  }
}

export const Route = createFileRoute('/api/ai/images/$id/priority')({
  server: { handlers: { POST } },
});
