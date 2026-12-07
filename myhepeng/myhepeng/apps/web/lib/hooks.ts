'use client';
import { useQuery } from '@tanstack/react-query';
import { useApi } from './api';
import { money } from './format';

export function useMe() {
  const api = useApi();
  return useQuery({ queryKey: ['me'], queryFn: () => api.me(), staleTime: 60_000 });
}
export function useCurrencies() {
  const api = useApi();
  return useQuery({ queryKey: ['currencies'], queryFn: () => api.currencies(), staleTime: 3_600_000 });
}
export function useCategories() {
  const api = useApi();
  return useQuery({ queryKey: ['categories'], queryFn: () => api.categories() });
}
export function useWallets(includeInactive = false) {
  const api = useApi();
  return useQuery({ queryKey: ['wallets', includeInactive], queryFn: () => api.wallets.list(includeInactive) });
}
/** Format uang dengan data mata uang yang sudah dimuat. */
export function useMoney() {
  const { data: currencies } = useCurrencies();
  return (minor: number | bigint, code: string) => money(minor, code, currencies);
}
