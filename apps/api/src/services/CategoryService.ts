import { SERVICE_FIELD_LIMITS } from '@rag-salon/shared-types';
import { db } from '../config/db';
import { HttpError } from '../utils/problemDetails';

export async function requireCategory(name: string): Promise<string> {
  if (!name || !(await db('service_categories').where({ name }).first('id')))
    throw new HttpError(422, 'Pilih kategori dari daftar kategori layanan.');
  return name;
}
export async function listCategories() {
  return db('service_categories').select('id', 'name').orderBy('id');
}
export async function changeCategory(raw: unknown, id?: number, remove = false) {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!remove && (!name || name.length > SERVICE_FIELD_LIMITS.categoryMax))
    throw new HttpError(422, 'Isi nama kategori dengan 1 sampai 24 karakter.');
  try {
    const q = db('service_categories');
    const [record] =
      id === undefined
        ? await q.insert({ name }).returning('*')
        : remove
          ? await q.where({ id }).del().returning('*')
          : await q.where({ id }).update({ name }).returning('*');
    if (!record) throw new HttpError(404, 'Kategori tidak ditemukan.');
    return record;
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err) {
      if (err.code === '23505') throw new HttpError(409, 'Nama kategori sudah dipakai.');
      if (err.code === '23503')
        throw new HttpError(
          409,
          'Pindahkan layanan ke kategori lain sebelum menghapus kategori ini.',
        );
    }
    throw err;
  }
}
