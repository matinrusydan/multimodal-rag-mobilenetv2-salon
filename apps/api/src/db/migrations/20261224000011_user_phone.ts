import type { Knex } from 'knex';

export async function up(db: Knex): Promise<void> {
  await db.raw('ALTER TABLE users ADD COLUMN IF NOT EXISTS phone varchar(20)');
}

export async function down(db: Knex): Promise<void> {
  await db.raw('ALTER TABLE users DROP COLUMN IF EXISTS phone');
}
