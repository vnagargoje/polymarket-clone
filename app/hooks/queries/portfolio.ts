import { createQuery } from 'react-query-kit';
import { getPositions } from '~/utils/utils';

export const usePositionsQuery = createQuery({
  queryKey: ['positions'],
  fetcher: (address: string) => getPositions(address),
  staleTime: 30000,
});
