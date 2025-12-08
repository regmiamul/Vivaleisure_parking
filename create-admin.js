// Script to create admin user with proper password hash
// Run: node create-admin.js

const bcrypt = require('bcryptjs');

async function createAdminHash() {
  const password = 'admin123';
  const hash = await bcrypt.hash(password, 10);
  
  console.log('\n========================================');
  console.log('Admin User SQL:');
  console.log('========================================\n');
  console.log(`DELETE FROM users WHERE email = 'admin@parking.com';`);
  console.log(`\nINSERT INTO users (email, name, password_hash, role, is_active)`);
  console.log(`VALUES (`);
  console.log(`  'admin@parking.com',`);
  console.log(`  'Admin User',`);
  console.log(`  '${hash}',`);
  console.log(`  'admin',`);
  console.log(`  true`);
  console.log(`);\n`);
  console.log('========================================');
  console.log('Copy the INSERT statement above and run it in Supabase SQL Editor');
  console.log('========================================\n');
}

createAdminHash().catch(console.error);

