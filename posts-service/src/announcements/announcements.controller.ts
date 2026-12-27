import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AnnouncementsService } from './announcements.service';
import { AnnouncementDto, AnnouncementIdDto, AnnouncementLocaleDto, AnnouncementUpdateDto } from './dto';

@Controller()
export class AnnouncementsController {
    constructor(private readonly announcements: AnnouncementsService) {}

    @MessagePattern('announcements.active')
    active(@Payload() dto: AnnouncementLocaleDto) {
        return this.announcements.active(dto.locale);
    }

    @MessagePattern('announcements.list')
    list() {
        return this.announcements.list();
    }

    @MessagePattern('announcements.create')
    create(@Payload() dto: AnnouncementDto) {
        return this.announcements.create(dto);
    }

    @MessagePattern('announcements.update')
    update(@Payload() dto: AnnouncementUpdateDto) {
        return this.announcements.update(dto);
    }

    @MessagePattern('announcements.delete')
    remove(@Payload() dto: AnnouncementIdDto) {
        return this.announcements.remove(dto.id);
    }
}
