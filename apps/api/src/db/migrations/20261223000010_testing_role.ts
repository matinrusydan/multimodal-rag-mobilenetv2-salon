import type { Knex } from 'knex';

const CODE = 'TESTING';

/** Role for the end-to-end test account: customer permissions plus /api/testing. */
export async function up(db: Knex): Promise<void> {
  await db('roles')
    .insert({
      name: 'Testing',
      code: CODE,
      type: 1,
      status: 'active',
      description: 'Akun uji E2E. Satu-satunya role yang bisa membuka /api/testing',
    })
    .onConflict('code')
    .ignore();
  await db.raw(
    `INSERT INTO role_permissions (role_id, permission_id)
     SELECT t.id, rp.permission_id
     FROM roles t
     JOIN roles c ON c.code = 'CUSTOMER'
     JOIN role_permissions rp ON rp.role_id = c.id
     WHERE t.code = ?
     ON CONFLICT DO NOTHING`,
    [CODE],
  );
}

export async function down(db: Knex): Promise<void> {
  await db('roles').where({ code: CODE }).del();
}
