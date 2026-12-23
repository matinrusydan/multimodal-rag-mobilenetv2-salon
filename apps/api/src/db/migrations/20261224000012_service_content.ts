import type { Knex } from 'knex';

/** What the website used to hardcode, so nothing disappears when it starts reading the database. */
const CONTENT: Record<string, { featured: boolean; benefits: string[] }> = {
  'signature-hair-spa': {
    featured: true,
    benefits: [
      'Melembapkan rambut kering',
      'Mengurangi rambut kusut',
      'Relaksasi kulit kepala',
      'Finishing blow natural',
    ],
  },
  'precision-haircut': {
    featured: true,
    benefits: [
      'Konsultasi bentuk potongan',
      'Layer dan framing presisi',
      'Cocok untuk refresh style',
      'Finishing styling ringan',
    ],
  },
  'keratin-smooth-treatment': {
    featured: true,
    benefits: [
      'Mengurangi frizz',
      'Rambut terasa lebih halus',
      'Membantu rambut mudah diatur',
      'Hasil tampak sleek natural',
    ],
  },
  'color-gloss-refresh': {
    featured: true,
    benefits: [
      'Refresh tone rambut',
      'Hasil glossy',
      'Dimensi warna lembut',
      'Konsultasi shade sebelum treatment',
    ],
  },
  'scalp-detox-therapy': {
    featured: false,
    benefits: [
      'Membersihkan buildup',
      'Kulit kepala terasa segar',
      'Massage relaksasi',
      'Cocok sebelum hair treatment',
    ],
  },
  'volume-blowout-styling': {
    featured: false,
    benefits: [
      'Volume natural',
      'Rambut terlihat rapi',
      'Cocok untuk acara',
      'Finishing lembut dan ringan',
    ],
  },
};

export async function up(db: Knex): Promise<void> {
  await db.schema.alterTable('services', (t) => {
    t.specificType('benefits', 'text[]').notNullable().defaultTo('{}');
    t.boolean('is_featured').notNullable().defaultTo(false);
  });
  for (const [slug, { featured, benefits }] of Object.entries(CONTENT)) {
    await db('services').where({ slug }).update({ benefits, is_featured: featured });
  }
}

export async function down(db: Knex): Promise<void> {
  await db.schema.alterTable('services', (t) => {
    t.dropColumn('benefits');
    t.dropColumn('is_featured');
  });
}
