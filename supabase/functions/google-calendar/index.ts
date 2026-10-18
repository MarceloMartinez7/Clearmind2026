import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { createCalendarHandler } from './handler.js';

const url = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
Deno.serve(createCalendarHandler(admin, {
  supabaseUrl: url,
  appUrl: Deno.env.get('GOOGLE_CALENDAR_APP_URL') || Deno.env.get('CLEARMIND_APP_URL') || '',
  clientId: Deno.env.get('GOOGLE_CALENDAR_CLIENT_ID') || '',
  clientSecret: Deno.env.get('GOOGLE_CALENDAR_CLIENT_SECRET') || '',
  encryptionKey: Deno.env.get('GOOGLE_CALENDAR_ENCRYPTION_KEY') || '',
}));
