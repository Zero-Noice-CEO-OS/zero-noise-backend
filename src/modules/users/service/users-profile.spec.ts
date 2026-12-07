import { ValidationPipe } from '@nestjs/common';
import type { PrismaService } from '../../../prisma/prisma.service';
import type { AuthService } from '../../auth/service/auth.service';
import type { EmailNotificationService } from '../../notifications/service/email-notification.service';
import { CompleteOnboardingDto } from '../dto/complete-onboarding.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { UsersService } from './users.service';

describe('Profile and onboarding', () => {
  const onboarding = { role: 'Builder', timezone: 'Asia/Kolkata', skills: ['Focus'], goalTitle: ' Ship the demo ', skipped: false };

  function setup() {
    const user = {
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue({ id: 'user-1', onboardingCompletedAt: new Date() }),
    };
    const tx = { user, skill: { createMany: jest.fn() }, goal: { create: jest.fn() } };
    const prisma = { user, $transaction: (run: (db: typeof tx) => unknown) => run(tx) };
    return { tx, service: new UsersService(prisma as unknown as PrismaService, {} as AuthService, {} as EmailNotificationService) };
  }

  it('accepts and persists role, mobile number, timezone, and name through the strict body validation', async () => {
    const { tx, service } = setup();
    const profile = { role: 'Builder', mobileNumber: '+91 98765 43210', timezone: 'Asia/Kolkata', name: 'Teja' };
    const dto = await new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })
      .transform({ ...profile, name: ' Teja ' }, { type: 'body', metatype: UpdateProfileDto });
    tx.user.update.mockResolvedValue(profile);
    await expect(service.updateProfile('user-1', dto)).resolves.toEqual(profile);
    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({
      data: profile,
      select: expect.objectContaining({ mobileNumber: true, onboardingCompletedAt: true }),
    }));
    await service.findOne('user-1');
    expect(tx.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ mobileNumber: true, role: true, onboardingCompletedAt: true }),
    }));
  });

  it('completes onboarding and creates the selected skill and optional goal only once', async () => {
    const { tx, service } = setup();
    const dto = await new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })
      .transform(onboarding, { type: 'body', metatype: CompleteOnboardingDto });
    await expect(service.completeOnboarding('user-1', dto)).resolves.toMatchObject({ onboardingCompletedAt: expect.any(Date) });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', onboardingCompletedAt: null },
      data: { onboardingCompletedAt: expect.any(Date), role: 'Builder', timezone: 'Asia/Kolkata' },
    });
    expect(tx.skill.createMany).toHaveBeenCalledWith({ data: [{ userId: 'user-1', name: 'Focus' }], skipDuplicates: true });
    expect(tx.goal.create).toHaveBeenCalledWith({ data: expect.objectContaining({ title: 'Ship the demo' }) });
    tx.user.updateMany.mockResolvedValue({ count: 0 });
    await service.completeOnboarding('user-1', dto);
    expect(tx.skill.createMany).toHaveBeenCalledTimes(1);
    expect(tx.goal.create).toHaveBeenCalledTimes(1);
  });

  it('marks a skipped onboarding complete without creating starter data', async () => {
    const { tx, service } = setup();
    await service.completeOnboarding('user-1', { ...onboarding, skipped: true });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', onboardingCompletedAt: null },
      data: { onboardingCompletedAt: expect.any(Date) },
    });
    expect(tx.skill.createMany).not.toHaveBeenCalled();
    expect(tx.goal.create).not.toHaveBeenCalled();
  });
});
