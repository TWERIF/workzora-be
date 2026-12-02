import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { AchievementsService } from './achievements.service';

export class UserRoleDto {
  @IsUUID()
  userId!: string;

  @IsIn(['client', 'freelancer', 'admin'])
  role!: string;
}

export class UpdateSettingDto {
  @IsString()
  @MaxLength(40)
  code!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  reward?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Controller()
export class AchievementsController {
  constructor(private readonly achievements: AchievementsService) {}

  @MessagePattern('rewards.achievements.me')
  me(@Payload() data: UserRoleDto) {
    return this.achievements.forUser(data.userId, data.role);
  }

  @MessagePattern('rewards.admin.achievements')
  list() {
    return this.achievements.listSettings();
  }

  @MessagePattern('rewards.admin.achievements.update')
  update(@Payload() data: UpdateSettingDto) {
    return this.achievements.updateSetting(data.code, { reward: data.reward, isActive: data.isActive });
  }
}
