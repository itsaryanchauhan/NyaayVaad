import type { User } from "@supabase/supabase-js";

import { AppError } from "@/domain/errors";
import { createClient } from "@/lib/supabase/server";

interface AuthClient {
  auth: {
    getUser(): Promise<{
      data: { user: Pick<User, "id" | "email"> | null };
      error: unknown;
    }>;
  };
}

export async function getOptionalUserFrom(client: AuthClient) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export async function requireUserFrom(client: AuthClient) {
  const user = await getOptionalUserFrom(client);
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Please sign in to continue.", 401);
  }
  return user;
}

export async function getOptionalUser() {
  return getOptionalUserFrom(await createClient());
}

export async function requireUser() {
  return requireUserFrom(await createClient());
}
