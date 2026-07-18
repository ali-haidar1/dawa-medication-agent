// The single Supabase client for the app. Only api.ts may import this — the UI never
// talks to Supabase directly (see app/README.md §3).

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy them from the Supabase " +
      "dashboard into app/.env.local, then restart `npm run dev`.",
  );
}

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: false },   // demo posture: single user, no auth flow yet
});

export const PHOTO_BUCKET = "prescription-photos";
