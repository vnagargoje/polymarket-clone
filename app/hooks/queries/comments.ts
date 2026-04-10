import { createQuery } from 'react-query-kit';
import { getComments } from '~/services/api/markets';
import type { Comment } from '~/types';

interface CommentsParams {
  parent_entity_id: string;
  fallback_id?: string;
  parent_entity_type?: 'Event' | 'Series' | 'market';
  limit?: number;
  offset?: number;
}

export const useCommentsQuery = createQuery({
  queryKey: ['comments'],
  fetcher: async (params: CommentsParams) => {
    const getArray = (res: any): Comment[] => {
      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.comments)) return res.comments;
      if (res && Array.isArray(res.data)) return res.data;
      return [];
    };

    try {
      const res = await getComments({
        parent_entity_id: params.parent_entity_id,
        parent_entity_type: params.parent_entity_type || 'Event',
        limit: params.limit || 50,
        offset: params.offset
      });

      let result = getArray(res);

      if (result.length > 0) return result;

      if (params.fallback_id && params.fallback_id !== params.parent_entity_id) {
        const res2 = await getComments({
          parent_entity_id: params.fallback_id,
          parent_entity_type: 'market',
          limit: params.limit || 50,
          offset: params.offset
        });
        return getArray(res2);
      }
      return result;
    } catch (err) {
      console.error("Failed to fetch comments:", err);
      return [];
    }
  },
});
