import { type ReservationRow, reservationRepository } from '../repositories/ReservationRepository';
import { settingsRepository } from '../repositories/SettingsRepository';
import { HttpError } from '../utils/problemDetails';
import { paymentService } from './PaymentService';

export const TESTING_ROLE = 'TESTING';
/** Guest bookings under this exact name count as test data and are removed after a run. */
export const TEST_GUEST_NAME = 'Tes E2E TIEN SALON';

const MODE_KEY = 'testing_mode';
const MODE_MINUTES = 30;

export interface TestingMode {
  enabled: boolean;
  until: string | null;
}

export class TestingService {
  /** Off unless an admin switched it on, and it switches itself off after a while. */
  async mode(): Promise<TestingMode> {
    const value = (await settingsRepository.get(MODE_KEY)) as { until?: unknown } | null;
    const until = typeof value?.until === 'string' ? value.until : null;
    const enabled = until !== null && Date.parse(until) > Date.now();
    return { enabled, until: enabled ? until : null };
  }

  async setMode(enabled: boolean): Promise<TestingMode> {
    const until = enabled ? new Date(Date.now() + MODE_MINUTES * 60_000).toISOString() : null;
    await settingsRepository.upsert(MODE_KEY, { until });
    return { enabled, until };
  }

  private isTestData(row: ReservationRow, userId: number): boolean {
    return row.user_id === null ? row.customer_name === TEST_GUEST_NAME : row.user_id === userId;
  }

  /** Stands in for the salon's payment check, for test reservations only. */
  async approvePayment(userId: number, reservationCode: string): Promise<{ status: string }> {
    const reservation = await reservationRepository.findByCode(reservationCode);
    if (!reservation || !this.isTestData(reservation, userId)) {
      throw new HttpError(404, 'Reservasi uji tidak ditemukan');
    }
    return paymentService.approveTestPayment(reservation.id, `testing:#${userId}`);
  }

  /** Removes the test data, then closes the endpoints. */
  async finish(userId: number): Promise<{ deleted: number; mode: TestingMode }> {
    const deleted = await reservationRepository.deleteTestData(userId, TEST_GUEST_NAME);
    return { deleted, mode: await this.setMode(false) };
  }
}

export const testingService = new TestingService();
