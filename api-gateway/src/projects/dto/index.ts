import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.dto';

const PROJECT_STATUSES = ['open', 'awaiting_payment', 'in_progress', 'completed', 'closed'] as const;

const splitList = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split(',').map((item) => item.trim()).filter(Boolean) : value;

export class ProjectAttachmentDto {
  @ApiProperty()
  @IsUrl({ protocols: ['https'], require_protocol: true, host_whitelist: ['res.cloudinary.com'] })
  @MaxLength(500)
  url!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20 * 1024 * 1024)
  size!: number;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  type!: string;
}

export class CreateProjectDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(20000)
  description!: string;

  @ApiProperty({ type: [String], description: '1 to 3 category ids' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @IsUUID('all', { each: true })
  categories!: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  tags?: string[];

  @ApiProperty({ description: 'USD' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(20000)
  price!: number;

  @ApiPropertyOptional({ description: 'Mark the project as urgent (ASAP)' })
  @IsOptional()
  @IsBoolean()
  isUrgent?: boolean;

  @ApiPropertyOptional({ description: 'Freelancer for a private offer, hidden from the public list' })
  @IsOptional()
  @IsUUID()
  invitedFreelancerId?: string;

  @ApiPropertyOptional({ description: 'Expected delivery time in days', minimum: 1, maximum: 365 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  time?: number;

  @ApiPropertyOptional({ type: [ProjectAttachmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ProjectAttachmentDto)
  attachments?: ProjectAttachmentDto[];
}

export class FeaturedDto {
  @ApiProperty()
  @IsBoolean()
  isFeatured!: boolean;
}

export class UpdateProjectDto extends PartialType(OmitType(CreateProjectDto, ['invitedFreelancerId'] as const)) {}

export class AwaitingPaymentDto {
  @ApiProperty()
  @IsUUID()
  freelancerId!: string;
}

export class MyProjectsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PROJECT_STATUSES })
  @IsOptional()
  @IsIn(PROJECT_STATUSES)
  status?: string;

  @ApiPropertyOptional({ enum: ['deals'], description: 'Projects with a chosen freelancer: awaiting payment, in progress, completed' })
  @IsOptional()
  @IsIn(['deals'])
  group?: 'deals';
}

export class SearchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchTerm?: string;
}

export class FindProjectsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ description: 'Comma separated category ids' })
  @IsOptional()
  @Transform(splitList)
  @IsArray()
  @IsUUID('all', { each: true })
  categories?: string[];

  @ApiPropertyOptional({ description: 'Comma separated tags' })
  @IsOptional()
  @Transform(splitList)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: ['new', 'top'], description: 'top: featured first, then by views' })
  @IsOptional()
  @IsIn(['new', 'top'])
  sort?: 'new' | 'top';
}

export class AdminProjectsQueryDto extends FindProjectsQueryDto {
  @ApiPropertyOptional({ enum: PROJECT_STATUSES })
  @IsOptional()
  @IsIn(PROJECT_STATUSES)
  status?: string;
}
