import type { Knex } from 'knex';

const PERMISSIONS: ReadonlyArray<readonly [string, string]> = [
  ['services.read', 'services'],
  ['services.write', 'services'],
  ['services.delete', 'services'],
  ['reservations.create', 'reservations'],
  ['reservations.read', 'reservations'],
  ['reservations.read.own', 'reservations'],
  ['reservations.write', 'reservations'],
  ['payments.read', 'payments'],
  ['payments.write', 'payments'],
  ['payments.manage', 'payments'],
  ['users.read', 'users'],
  ['users.write', 'users'],
  ['users.delete', 'users'],
  ['users.manage', 'users'],
  ['roles.read', 'roles'],
  ['roles.write', 'roles'],
  ['roles.delete', 'roles'],
  ['roles.manage', 'roles'],
  ['permissions.read', 'permissions'],
  ['permissions.write', 'permissions'],
  ['permissions.delete', 'permissions'],
  ['routes.read', 'routes'],
  ['routes.write', 'routes'],
  ['routes.delete', 'routes'],
  ['menus.read', 'menus'],
  ['menus.write', 'menus'],
  ['menus.delete', 'menus'],
  ['menus.manage', 'menus'],
  ['settings.read', 'settings'],
  ['settings.write', 'settings'],
  ['knowledge.read', 'knowledge'],
  ['knowledge.write', 'knowledge'],
  ['knowledge.delete', 'knowledge'],
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  CUSTOMER: [
    'services.read',
    'reservations.create',
    'reservations.read.own',
    'payments.write',
    'payments.read',
  ],
  STAFF: [
    'services.read',
    'services.write',
    'reservations.create',
    'reservations.read',
    'reservations.write',
    'payments.read',
    'payments.write',
  ],
  ADMIN: PERMISSIONS.map(([name]) => name),
  SUPER_ADMIN: PERMISSIONS.map(([name]) => name),
};

const ADMIN_ROUTES = [
  { path: '/admin', name: 'Dashboard Admin', title: 'Dashboard', method: 'GET' },
  { path: '/admin/services', name: 'Kelola Layanan', title: 'Layanan & Harga', method: 'GET' },
  { path: '/admin/reservations', name: 'Kelola Reservasi', title: 'Reservasi', method: 'GET' },
  { path: '/admin/payments', name: 'Kelola Pembayaran', title: 'Pembayaran', method: 'GET' },
  { path: '/admin/reports', name: 'Laporan Salon', title: 'Laporan', method: 'GET' },
  { path: '/admin/settings', name: 'Pengaturan Salon', title: 'Info Salon', method: 'GET' },
  { path: '/admin/knowledge', name: 'Kelola Dokumen RAG', title: 'Dokumen RAG', method: 'GET' },
  { path: '/admin/users', name: 'Kelola Pengguna', title: 'Pengguna', method: 'GET' },
  { path: '/admin/roles', name: 'Kelola Role', title: 'Role', method: 'GET' },
  { path: '/admin/permissions', name: 'Kelola Permission', title: 'Permission', method: 'GET' },
  { path: '/admin/routes', name: 'Kelola Route', title: 'Routes', method: 'GET' },
  { path: '/admin/menus', name: 'Kelola Menu', title: 'Menu', method: 'GET' },
  { path: '/admin/role-menus', name: 'Kelola Akses Menu', title: 'Akses Menu', method: 'GET' },
];

const PUBLIC_MENUS = [
  { name: 'Beranda', path: '/home', icon: 'home', sort_order: 1 },
  { name: 'Layanan', path: '/services', icon: 'scissors', sort_order: 2 },
  { name: 'Konsultasi', path: '/consult', icon: 'sparkles', sort_order: 3 },
  { name: 'Reservasi Baru', path: '/reservation', icon: 'calendar', sort_order: 4 },
  { name: 'Pembayaran', path: '/payment', icon: 'wallet', sort_order: 5 },
];

interface AdminMenuNode {
  name: string;
  path: string;
  icon: string | null;
  children?: AdminMenuNode[];
}

const ADMIN_MENU_TREE: AdminMenuNode[] = [
  {
    name: 'Dashboard',
    path: '#',
    icon: null,
    children: [{ name: 'Dashboard', path: '/admin', icon: 'dashboard' }],
  },
  {
    name: 'Manajemen Salon',
    path: '#',
    icon: null,
    children: [
      { name: 'Layanan & Harga', path: '/admin/services', icon: 'scissors' },
      { name: 'Laporan', path: '/admin/reports', icon: 'chart' },
    ],
  },
  {
    name: 'Transaksi',
    path: '#',
    icon: null,
    children: [
      { name: 'Reservasi', path: '/admin/reservations', icon: 'calendar' },
      { name: 'Pembayaran', path: '/admin/payments', icon: 'wallet' },
    ],
  },
  {
    name: 'Konten & Info',
    path: '#',
    icon: null,
    children: [
      { name: 'Info Salon', path: '/admin/settings', icon: 'settings' },
      { name: 'Dokumen RAG', path: '/admin/knowledge', icon: 'file' },
    ],
  },
  {
    name: 'Akses & Keamanan',
    path: '#',
    icon: null,
    children: [
      {
        name: 'Manajemen Menu',
        path: '#',
        icon: 'shield',
        children: [
          { name: 'Pengguna', path: '/admin/users', icon: 'users' },
          { name: 'Role', path: '/admin/roles', icon: 'shield' },
          { name: 'Permission', path: '/admin/permissions', icon: 'key' },
          { name: 'Routes', path: '/admin/routes', icon: 'route' },
          { name: 'Menu', path: '/admin/menus', icon: 'list' },
          { name: 'Akses Menu', path: '/admin/role-menus', icon: 'shield' },
        ],
      },
    ],
  },
];

/** Migrasi idempoten RBAC penuh + kolom QRIS statis & log webhook Telegram. */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE payments
      ALTER COLUMN status TYPE varchar(32),
      ADD COLUMN IF NOT EXISTS base_amount integer,
      ADD COLUMN IF NOT EXISTS unique_code integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS qris_payload text,
      ADD COLUMN IF NOT EXISTS qris_nmid varchar(64),
      ADD COLUMN IF NOT EXISTS qris_merchant_name varchar(100),
      ADD COLUMN IF NOT EXISTS confirmed_by_customer_at timestamp,
      ADD COLUMN IF NOT EXISTS verified_by varchar(120),
      ADD COLUMN IF NOT EXISTS rejection_reason text;
  `);

  await knex.raw(`
    CREATE TABLE IF NOT EXISTS payment_webhook_logs (
      id serial PRIMARY KEY,
      source varchar(40) NOT NULL,
      event_type varchar(60) NOT NULL,
      payment_id integer REFERENCES payments(id) ON DELETE SET NULL,
      reservation_code varchar(50),
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      status varchar(30) NOT NULL DEFAULT 'received',
      created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await knex.transaction(async (trx) => {
    await trx('permissions')
      .insert(PERMISSIONS.map(([name, resource]) => ({ name, resource })))
      .onConflict('name')
      .ignore();

    const permRows = await trx('permissions')
      .select(['id', 'name'])
      .whereIn(
        'name',
        PERMISSIONS.map(([name]) => name),
      );
    const permIdByName = new Map(permRows.map((p) => [p.name as string, p.id as number]));

    await trx('roles')
      .insert([
        {
          name: 'Super Admin',
          code: 'SUPER_ADMIN',
          type: 0,
          status: 'active',
          description: 'Akses penuh sistem',
        },
        {
          name: 'Admin',
          code: 'ADMIN',
          type: 1,
          status: 'active',
          description: 'Pengelola layanan & RBAC',
        },
        {
          name: 'Staff',
          code: 'STAFF',
          type: 1,
          status: 'active',
          description: 'Staff salon',
        },
        {
          name: 'Customer',
          code: 'CUSTOMER',
          type: 1,
          status: 'active',
          description: 'Pelanggan',
        },
      ])
      .onConflict('code')
      .ignore();

    const roleRows = await trx('roles')
      .select(['id', 'code'])
      .whereIn('code', ['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']);
    const roleIdByCode = new Map(roleRows.map((r) => [r.code as string, r.id as number]));

    const rolePermRows: Array<{ role_id: number; permission_id: number }> = [];
    for (const [code, permNames] of Object.entries(ROLE_PERMISSION_MAP)) {
      const roleId = roleIdByCode.get(code);
      if (!roleId) continue;
      for (const permName of permNames) {
        const permId = permIdByName.get(permName);
        if (permId) {
          rolePermRows.push({ role_id: roleId, permission_id: permId });
        }
      }
    }
    if (rolePermRows.length > 0) {
      await trx('role_permissions')
        .insert(rolePermRows)
        .onConflict(['role_id', 'permission_id'])
        .ignore();
    }

    const existingRoutes = await trx('routes')
      .select(['id', 'path'])
      .whereIn(
        'path',
        ADMIN_ROUTES.map((r) => r.path),
      );
    const routeIdByPath = new Map(existingRoutes.map((r) => [r.path as string, r.id as number]));
    const newRoutes = ADMIN_ROUTES.filter((r) => !routeIdByPath.has(r.path));
    if (newRoutes.length > 0) {
      const inserted = await trx('routes')
        .insert(newRoutes.map((r) => ({ ...r, status: 'active' })))
        .returning(['id', 'path']);
      for (const r of inserted) {
        routeIdByPath.set(r.path as string, r.id as number);
      }
    }

    const adminRoleId = roleIdByCode.get('ADMIN');
    const superAdminRoleId = roleIdByCode.get('SUPER_ADMIN');
    const staffRoleId = roleIdByCode.get('STAFF');
    const customerRoleId = roleIdByCode.get('CUSTOMER');

    const routeRoleLinks: Array<{ role_id: number; route_id: number }> = [];
    for (const r of ADMIN_ROUTES) {
      const routeId = routeIdByPath.get(r.path);
      if (!routeId) continue;
      if (adminRoleId) routeRoleLinks.push({ role_id: adminRoleId, route_id: routeId });
      if (superAdminRoleId) routeRoleLinks.push({ role_id: superAdminRoleId, route_id: routeId });
    }
    if (routeRoleLinks.length > 0) {
      await trx('role_routes').insert(routeRoleLinks).onConflict(['role_id', 'route_id']).ignore();
    }

    const existingPublicMenus = await trx('menus')
      .select(['id', 'path'])
      .whereIn(
        'path',
        PUBLIC_MENUS.map((m) => m.path),
      );
    const publicMenuIdByPath = new Map(
      existingPublicMenus.map((m) => [m.path as string, m.id as number]),
    );
    const missingPublic = PUBLIC_MENUS.filter((m) => !publicMenuIdByPath.has(m.path));
    if (missingPublic.length > 0) {
      const inserted = await trx('menus')
        .insert(missingPublic.map((m) => ({ ...m, parent_id: null, status: 'active' })))
        .returning(['id', 'path']);
      for (const m of inserted) {
        publicMenuIdByPath.set(m.path as string, m.id as number);
      }
    }

    const menuRoleLinks: Array<{ role_id: number; menu_id: number }> = [];
    for (const m of PUBLIC_MENUS) {
      const menuId = publicMenuIdByPath.get(m.path);
      if (!menuId) continue;
      for (const rid of [customerRoleId, staffRoleId, adminRoleId, superAdminRoleId]) {
        if (rid) menuRoleLinks.push({ role_id: rid, menu_id: menuId });
      }
    }

    const adminMenuIds: number[] = [];
    async function upsertAdminMenu(
      node: AdminMenuNode,
      parentId: number | null,
      sortOrder: number,
    ): Promise<number> {
      const isGroup = node.path === '#' || Boolean(node.children?.length);
      const existing = isGroup
        ? await trx('menus').where({ name: node.name, path: '#' }).first()
        : await trx('menus').where({ path: node.path }).first();

      let id: number;
      if (existing) {
        id = existing.id as number;
        await trx('menus').where({ id }).update({
          name: node.name,
          icon: node.icon,
          parent_id: parentId,
          sort_order: sortOrder,
          status: 'active',
        });
      } else {
        const [inserted] = await trx('menus')
          .insert({
            name: node.name,
            path: isGroup ? '#' : node.path,
            icon: node.icon,
            parent_id: parentId,
            sort_order: sortOrder,
            status: 'active',
          })
          .returning(['id']);
        id = inserted.id as number;
      }
      adminMenuIds.push(id);

      if (node.children) {
        let childOrder = 1;
        for (const child of node.children) {
          await upsertAdminMenu(child, id, childOrder);
          childOrder += 1;
        }
      }
      return id;
    }

    let rootOrder = 1;
    for (const node of ADMIN_MENU_TREE) {
      await upsertAdminMenu(node, null, rootOrder);
      rootOrder += 1;
    }

    for (const rid of [adminRoleId, superAdminRoleId]) {
      if (!rid) continue;
      for (const mid of adminMenuIds) {
        menuRoleLinks.push({ role_id: rid, menu_id: mid });
      }
    }

    if (menuRoleLinks.length > 0) {
      await trx('role_menus').insert(menuRoleLinks).onConflict(['role_id', 'menu_id']).ignore();
    }
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('payment_webhook_logs');
  await knex.raw(`
    ALTER TABLE payments
      DROP COLUMN IF EXISTS base_amount,
      DROP COLUMN IF EXISTS unique_code,
      DROP COLUMN IF EXISTS qris_payload,
      DROP COLUMN IF EXISTS qris_nmid,
      DROP COLUMN IF EXISTS qris_merchant_name,
      DROP COLUMN IF EXISTS confirmed_by_customer_at,
      DROP COLUMN IF EXISTS verified_by,
      DROP COLUMN IF EXISTS rejection_reason;
  `);
}
