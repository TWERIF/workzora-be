import { Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notifier } from '../common/notifier';
import { Portfolio } from '../portfolio/entities/portfolio.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../types';

const filled = (value: string | null | undefined) => Boolean(value?.trim());

export const freelancerCompletion = (user: User, portfolioCount: number) => {
  const checks = [
    filled(user.firstName),
    filled(user.lastName),
    filled(user.username),
    filled(user.email),
    filled(user.phone),
    filled(user.country),
    filled(user.city),
    user.skills.filter(Boolean).length > 0,
    Number(user.rate) > 0,
  ];
  const base = Math.round((checks.filter(Boolean).length / checks.length) * 85);
  return Math.min(base + (portfolioCount >= 5 ? 15 : 0), 100);
};

export const clientCompletion = (user: User) => {
  const checks = [
    filled(user.firstName),
    filled(user.lastName),
    filled(user.phone),
    filled(user.country),
    filled(user.city),
    filled(user.bio),
    Boolean(user.avatarUrl),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
};

const kyivDay = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

@Injectable()
export class ProfileProgress {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Portfolio) private readonly portfolio: Repository<Portfolio>,
    private readonly notifier: Notifier,
  ) {}

  async completion(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) return null;
    const portfolioCount = await this.portfolio.count({ where: { userId } });
    return {
      user,
      portfolioCount,
      completion: user.role === UserRole.CLIENT ? clientCompletion(user) : freelancerCompletion(user, portfolioCount),
    };
  }

  async emitProfile(userId: string) {
    const result = await this.completion(userId);
    if (!result) return;
    const { user, portfolioCount, completion } = result;
    this.notifier.reward({
      type: 'user.profile',
      userId,
      completion,
      hasBasics: filled(user.firstName) && Boolean(user.avatarUrl) && filled(user.bio),
      skillsCount: user.skills.filter(Boolean).length,
      portfolioCount,
    });
  }

  emitActivity(userId: string, previous: Date | null) {
    const now = new Date();
    if (previous && kyivDay(previous) === kyivDay(now)) return;
    this.notifier.reward({ type: 'user.active', userId });
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([User, Portfolio])],
  providers: [ProfileProgress],
  exports: [ProfileProgress],
})
export class ProgressModule {}
