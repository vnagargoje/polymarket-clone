import type { LoaderFunctionArgs } from 'react-router';
import { proxyRelayerLoader } from '../_proxy';

export async function loader(args: LoaderFunctionArgs) {
    const { params } = args;
    const jobId = params.jobId;
    if (!jobId) {
        return Response.json({ success: false, error: 'jobId required' }, { status: 400 });
    }

    return proxyRelayerLoader(args, `/api/relayer/status/${encodeURIComponent(jobId)}`);
}
