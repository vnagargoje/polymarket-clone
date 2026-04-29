import type { ActionFunctionArgs } from 'react-router';
import { proxyRelayerAction } from './_proxy';

export async function action(args: ActionFunctionArgs) {
    return proxyRelayerAction(args, '/api/relayer/exec-withdraw');
}
