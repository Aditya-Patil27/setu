'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { gw } from '@/lib/gateway';

/** Revoke one consent artifact, then return to the list with the outcome. */
export async function revokeConsent(formData: FormData): Promise<void> {
  const id = String(formData.get('id') ?? '');
  // The id is interpolated into a path, so it is checked here, not trusted.
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/consents?result=invalid');

  const res = await gw<{ id: string; status: string }>(`/consents/${id}/revoke`, {
    method: 'POST',
  });
  revalidatePath('/consents');
  redirect(res.ok ? '/consents?result=revoked' : `/consents?result=failed&reason=${res.kind}`);
}
