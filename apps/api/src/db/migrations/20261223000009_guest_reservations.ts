import type { Knex } from 'knex';

// Guests book without an account: they are identified by name, phone and a random access code.
// Existing rows keep their user_id, so nothing has to be backfilled.
export async function up(db: Knex): Promise<void> {
  await db.raw(`
    ALTER TABLE reservations
      ALTER COLUMN user_id DROP NOT NULL,
      ADD COLUMN customer_name varchar(100),
      ADD COLUMN customer_phone varchar(20),
      ADD COLUMN access_code varchar(12) UNIQUE,
      ADD CONSTRAINT reservations_owner_or_guest CHECK (
        user_id IS NOT NULL
        OR (customer_name IS NOT NULL AND customer_phone IS NOT NULL AND access_code IS NOT NULL)
      );
    ALTER TABLE payments ALTER COLUMN user_id DROP NOT NULL;
  `);
}

// Fails on purpose while guest rows exist, instead of silently deleting real bookings.
export async function down(db: Knex): Promise<void> {
  await db.raw(`
    ALTER TABLE payments ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE reservations
      ALTER COLUMN user_id SET NOT NULL,
      DROP CONSTRAINT IF EXISTS reservations_owner_or_guest,
      DROP COLUMN IF EXISTS access_code,
      DROP COLUMN IF EXISTS customer_phone,
      DROP COLUMN IF EXISTS customer_name;
  `);
}
