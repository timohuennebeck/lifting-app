import { forgetPushToken } from './push-token';
import { supabase } from './supabase';

/** Signs out on this phone, which stops getting the account's notifications first. */
export async function signOut() {
  await forgetPushToken();
  await supabase.auth.signOut();
}
