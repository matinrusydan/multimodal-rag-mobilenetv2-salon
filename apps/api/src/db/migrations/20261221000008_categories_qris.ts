import type { Knex } from 'knex';

// Preserve existing service names, IDs and the catalog contract during a rolling deploy.
// The category name is a natural foreign key. Renames propagate to every service in one statement.
export async function up(db: Knex): Promise<void> {
  await db.raw(`
 CREATE TABLE service_categories (
   id serial PRIMARY KEY,
   name varchar(24) UNIQUE NOT NULL CHECK (name = btrim(name) AND length(name)>0)
 );
 CREATE UNIQUE INDEX service_categories_normalized ON service_categories(lower(name));
 UPDATE services SET category=coalesce(nullif(btrim(category),''),'Lainnya')
 WHERE category IS NULL OR category<>btrim(category) OR category='';
 INSERT INTO service_categories(name)
 SELECT min(category) FROM services GROUP BY lower(category) ORDER BY min(id);
 UPDATE services s SET category=c.name FROM service_categories c
 WHERE lower(c.name)=lower(s.category) AND c.name<>s.category;
 ALTER TABLE services ALTER COLUMN category SET NOT NULL,
 ADD CONSTRAINT services_category_ref FOREIGN KEY(category) REFERENCES service_categories(name)
 ON UPDATE CASCADE ON DELETE RESTRICT;
 CREATE TABLE qris_config (
   id integer PRIMARY KEY CHECK(id=1),
   merchant_name varchar(25) NOT NULL,
   nmid varchar(20) NOT NULL,
   payload text NOT NULL,
   webhook_digest text,
   updated_at timestamptz NOT NULL DEFAULT now()
 );
 `);
}
export async function down(db: Knex): Promise<void> {
  await db.raw(`ALTER TABLE services DROP CONSTRAINT IF EXISTS services_category_ref,
 ALTER COLUMN category DROP NOT NULL;
 DROP TABLE IF EXISTS service_categories;
 DROP TABLE IF EXISTS qris_config;`);
}
