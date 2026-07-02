import { PrismaClient, GoalLevel, GoalStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // 1. Create Demo User
  const passwordHash = await bcrypt.hash('demo1234', 10);
  const user = await prisma.user.upsert({
    where: { email: 'demo@zeronoiseceo.com' },
    update: {},
    create: {
      name: 'Demo CEO',
      email: 'demo@zeronoiseceo.com',
      password: passwordHash,
      timezone: 'UTC',
    },
  });

  console.log(`👤 Created/Verified User: ${user.email} (${user.id})`);

  // 2. Create User Preference
  await prisma.userPreference.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      theme: 'light',
      dayStart: '09:00',
      dayEnd: '17:00',
      reminderEnabled: true,
      notificationEnabled: true,
      aiEnabled: true,
    },
  });
  console.log('⚙️ Created User Preferences');

  // 3. Create Notification Preference
  const countPref = await prisma.notificationPreference.count({
    where: { userId: user.id },
  });
  if (countPref === 0) {
    await prisma.notificationPreference.create({
      data: {
        userId: user.id,
        morningReminder: true,
        eveningReminder: true,
        weeklyReminder: true,
        monthlyReminder: true,
        goalReminder: true,
        deepWorkReminder: true,
      },
    });
  }
  console.log('🔔 Created Notification Preferences');

  // 4. Create Three Skills
  const skillsData = [
    { name: 'Reading', baselineScore: 1, currentScore: 1 },
    { name: 'Writing', baselineScore: 1, currentScore: 1 },
    { name: 'Leadership', baselineScore: 1, currentScore: 1 },
  ];

  for (const skill of skillsData) {
    await prisma.skill.upsert({
      where: {
        userId_name: {
          userId: user.id,
          name: skill.name,
        },
      },
      update: {},
      create: {
        userId: user.id,
        name: skill.name,
        baselineScore: skill.baselineScore,
        currentScore: skill.currentScore,
      },
    });
  }
  console.log('🎯 Created Skills (Reading, Writing, Leadership)');

  // 5. Create Three Goals (Daily, Monthly, Annual)
  const goalsData = [
    {
      level: GoalLevel.Daily,
      title: 'Maintain zero inbox',
      metric: 'Percentage of emails cleared',
      baseline: 0,
      target: 100,
      currentValue: 0,
      progress: 0,
      deadline: new Date(new Date().setHours(23, 59, 59, 999)),
      nextAction: 'Process incoming emails at 4 PM',
      status: GoalStatus.Active,
    },
    {
      level: GoalLevel.Monthly,
      title: 'Ship 4 product feature updates',
      metric: 'Features deployed to production',
      baseline: 0,
      target: 4,
      currentValue: 0,
      progress: 0,
      deadline: new Date(
        new Date().getFullYear(),
        new Date().getMonth() + 1,
        0,
      ),
      nextAction: 'Finalize specification for feature 1',
      status: GoalStatus.Active,
    },
    {
      level: GoalLevel.Annual,
      title: 'Achieve $2M Annual Recurring Revenue',
      metric: 'ARR in USD',
      baseline: 500000,
      target: 2000000,
      currentValue: 500000,
      progress: 0,
      deadline: new Date(new Date().getFullYear(), 11, 31, 23, 59, 59),
      nextAction: 'Launch Q1 enterprise marketing campaign',
      status: GoalStatus.Active,
    },
  ];

  for (const goal of goalsData) {
    const existingGoal = await prisma.goal.findFirst({
      where: {
        userId: user.id,
        level: goal.level,
        title: goal.title,
      },
    });

    if (!existingGoal) {
      await prisma.goal.create({
        data: {
          userId: user.id,
          level: goal.level,
          title: goal.title,
          metric: goal.metric,
          baseline: goal.baseline,
          target: goal.target,
          currentValue: goal.currentValue,
          progress: goal.progress,
          deadline: goal.deadline,
          nextAction: goal.nextAction,
          status: goal.status,
        },
      });
    }
  }
  console.log('🏆 Created Goals (Daily, Monthly, Annual)');
  console.log('🌱 Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
