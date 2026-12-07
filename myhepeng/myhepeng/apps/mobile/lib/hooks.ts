import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { money } from './format';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.me(), staleTime: 60_000 });
export const useCurrencies = () => useQuery({ queryKey: ['currencies'], queryFn: () => api.currencies(), staleTime: 3_600_000 });
export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => api.categories() });
export const useWallets = (includeInactive = false) => useQuery({ queryKey: ['wallets', includeInactive], queryFn: () => api.wallets.list(includeInactive) });
export function useMoney() {
  const { data } = useCurrencies();
  return (minor: number | bigint, code: string) => money(minor, code, data);
}
