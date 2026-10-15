import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { createAccountHandler } from './handler.js';

const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(createAccountHandler(admin, Deno.env.get('CLEARMIND_APP_URL') || ''));
