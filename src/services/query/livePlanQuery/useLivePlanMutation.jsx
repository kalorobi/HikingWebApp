import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../SupabaseClient';

// --- INSERT ---
export function useInsertLivePlanRoute() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newRoute) => {
      // newRoute pl. { mountain: 'Mátra', name: '...', status: 'open', ... }
      const { data, error } = await supabase
        .from('live_plan_routes')
        .insert(newRoute)
        .select();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['live-plan-routes', variables.mountain],
      });
      queryClient.invalidateQueries({
        queryKey: ["mountains", variables.user_id],
      });
    },
  });
}

// --- MENTÉS A SZERKESZTŐBŐL (új vagy meglévő terv) ---
// A useUpdateLivePlanRoute nem írja a mountain mezőt, a szerkesztőben viszont
// az is módosítható, ezért ez külön hook.
export function useSaveLivePlanRoute() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, values }) => {
      const table = supabase.from('live_plan_routes');
      const query = id ? table.update(values).eq('id', id) : table.insert(values);
      // single(): ha a jogosultság (RLS) miatt egy sor sem íródott, hibát kapunk
      const { data, error } = await query.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['live-plan-routes'] });
      queryClient.invalidateQueries({ queryKey: ['mountains'] });
    },
  });
}

// --- UPDATE ---
export function useUpdateLivePlanRoute() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, user_id, mountain, ...updates }) => {
      // a mountain-t itt csak azért vesszük ki, hogy ne próbáljuk meg beírni a DB-be
      const { data, error } = await supabase
        .from('live_plan_routes')
        .update(updates)
        .eq('id', id)
        .select();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['live-plan-routes', variables.mountain],
      });
      queryClient.invalidateQueries({
        queryKey: ["mountains", variables.user_id],
      });
    },
  });
}

/*
  const { data: routes, isLoading } = useLivePlanRoutes(mountain);
  const { mutate: insertRoute, isPending: isInserting } = useInsertLivePlanRoute();
  const handleCreate = () => {
    insertRoute({
      mountain,
      name: 'Új útvonal',
      status: 'open',
    });
  };
*/