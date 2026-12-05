import { supabase } from '../src/lib/supabase';

async function main() {
  const email = process.env.ADMIN_EMAIL || "";
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD env vars.");
  const { data: adminUser } = await supabase.auth.signInWithPassword({ email, password });
  console.log('Admin user signed in:', adminUser.user?.id);

  // Check profiles
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .in('full_name', ['Pradeep Classes Owner', 'Aarohi Singh']);
  console.log('Profiles:', profiles);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
