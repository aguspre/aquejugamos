import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = {
  userUpdate: vi.fn(),
};

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    user: {
      update: (...a: unknown[]) => m.userUpdate(...a),
    },
  },
}));

import { updateUserProfile } from '../auth.service.js';

const baseUser = {
  id: 'u1',
  email: 'rodri@example.com',
  firebaseUid: null,
  displayName: 'Rodri',
  avatarUrl: null,
  bggUsername: null,
  phone: null as string | null,
  showPhoneOnSale: false,
  lastBggSyncAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

const PHONE = '+5491112345678';
const updateArgs = () => m.userUpdate.mock.calls[0][0];

describe('updateUserProfile showPhoneOnSale', () => {
  beforeEach(() => {
    m.userUpdate.mockReset();
    m.userUpdate.mockImplementation(async ({ data }: { data: object }) => ({
      ...baseUser,
      ...data,
    }));
  });

  it('borrar el teléfono apaga la opción', async () => {
    const user = await updateUserProfile('u1', { phone: null });
    expect(updateArgs()).toEqual({
      where: { id: 'u1' },
      data: { phone: null, showPhoneOnSale: false },
    });
    expect(user.showPhoneOnSale).toBe(false);
  });

  it('borrar el teléfono gana aunque el pedido intente activar', async () => {
    await updateUserProfile('u1', { phone: null, showPhoneOnSale: true });
    expect(updateArgs().data).toEqual({ phone: null, showPhoneOnSale: false });
  });

  it('activar junto con un teléfono nuevo no exige uno guardado', async () => {
    const user = await updateUserProfile('u1', { phone: PHONE, showPhoneOnSale: true });
    expect(updateArgs().where).toEqual({ id: 'u1' });
    expect(user).toMatchObject({ phone: PHONE, showPhoneOnSale: true });
  });

  it('activar sin mandar teléfono exige uno guardado en el mismo UPDATE', async () => {
    await updateUserProfile('u1', { showPhoneOnSale: true });
    expect(updateArgs()).toEqual({
      where: { id: 'u1', phone: { not: null } },
      data: { showPhoneOnSale: true },
    });
  });

  it('si no hay teléfono guardado devuelve PHONE_REQUIRED', async () => {
    m.userUpdate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      }),
    );
    await expect(updateUserProfile('u1', { showPhoneOnSale: true })).rejects.toMatchObject({
      statusCode: 400,
      code: 'PHONE_REQUIRED',
    });
  });

  it('desactivar no exige teléfono', async () => {
    await updateUserProfile('u1', { showPhoneOnSale: false });
    expect(updateArgs()).toEqual({ where: { id: 'u1' }, data: { showPhoneOnSale: false } });
  });

  it('cambiar solo el teléfono o el nombre no toca el flag', async () => {
    await updateUserProfile('u1', { phone: PHONE });
    expect(updateArgs().data).toEqual({ phone: PHONE });
    m.userUpdate.mockClear();
    await updateUserProfile('u1', { displayName: 'Rodrigo' });
    expect(updateArgs().data).toEqual({ displayName: 'Rodrigo' });
  });
});
