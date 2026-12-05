export type CoachingClient = {
  user_id: string;
  full_name: string | null;
  email: string;
  designated_at: string;
};

export type CoachingUser = Omit<CoachingClient, "designated_at"> & { is_designated: boolean };
export type CoachingPage<T> = { items: T[]; page: number; hasMore: boolean };
