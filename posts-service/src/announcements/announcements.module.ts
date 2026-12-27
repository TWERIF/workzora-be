import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Announcement } from './announcement.entity';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

@Module({
    imports: [TypeOrmModule.forFeature([Announcement])],
    providers: [AnnouncementsService],
    controllers: [AnnouncementsController],
})
export class AnnouncementsModule {}
