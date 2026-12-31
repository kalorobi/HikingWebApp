import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../SupabaseClient';

export function useLivePlanRoutes(userId, mountain) {
  return useQuery({
    queryKey: ['live-plan-routes', userId, mountain],

    queryFn: async () => {
      const { data, error } = await supabase
        .from('live_plan_routes')
        .select('id, user_id, plan_name, description, link, mountain, is_ready, is_active, is_ok, geojson, created_at')
        .eq('user_id', userId)
        .eq('is_ok', false)
        .eq('mountain', mountain)
        .order('id', { ascending: false });

      if (error) {
        throw error;
      }

      return data;
    },

    enabled: Boolean(userId && mountain),
  });
}