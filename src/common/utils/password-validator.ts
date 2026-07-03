import { BadRequestException } from '@nestjs/common';

export const COMMON_WEAK_PASSWORDS = [
  'password',
  'password123',
  '12345678',
  'qwerty',
  'admin',
  'admin123',
  'welcome',
  'iloveyou',
  'abc123',
  'letmein',
];

export function validatePasswordStrength(password: string) {
  if (!password) {
    throw new BadRequestException('Password is required.');
  }
  if (password.length < 8 || password.length > 64) {
    throw new BadRequestException('Password must be between 8 and 64 characters.');
  }
  if (password.startsWith(' ') || password.endsWith(' ')) {
    throw new BadRequestException('Password cannot contain leading or trailing spaces.');
  }
  if (!/[A-Z]/.test(password)) {
    throw new BadRequestException('Password must contain at least one uppercase letter (A-Z).');
  }
  if (!/[a-z]/.test(password)) {
    throw new BadRequestException('Password must contain at least one lowercase letter (a-z).');
  }
  if (!/[0-9]/.test(password)) {
    throw new BadRequestException('Password must contain at least one number (0-9).');
  }
  if (!/[!@#$%^&*()_+\-=\[\]\{\}\|;:\'",.<>?\/\\~`]/.test(password)) {
    throw new BadRequestException('Password must contain at least one special character.');
  }
  if (COMMON_WEAK_PASSWORDS.includes(password.toLowerCase().trim())) {
    throw new BadRequestException('Password is too common or weak. Please select a stronger password.');
  }
}
