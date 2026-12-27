import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Announcement } from './announcement.entity';
import { AnnouncementDto, AnnouncementUpdateDto } from './dto';

const blankToNull = (value?: string | null) => (value?.trim() ? value.trim() : null);

@Injectable()
export class AnnouncementsService {
    constructor(@InjectRepository(Announcement) private readonly repository: Repository<Announcement>) {}

    active(locale?: string) {
        return this.repository.findOne({
            where: locale ? [{ isActive: true, locale }, { isActive: true, locale: IsNull() }] : { isActive: true },
            order: { updatedAt: 'DESC' },
        });
    }

    list() {
        return this.repository.find({ order: { updatedAt: 'DESC' } });
    }

    create(dto: AnnouncementDto) {
        return this.repository.save(this.repository.create(this.normalize(dto)));
    }

    async update({ id, ...dto }: AnnouncementUpdateDto) {
        const existing = await this.repository.findOne({ where: { id } });
        if (!existing) throw new RpcException({ statusCode: 404, message: 'Announcement not found' });
        return this.repository.save({ ...existing, ...this.normalize(dto) });
    }

    async remove(id: string) {
        await this.repository.delete(id);
        return { success: true };
    }

    private normalize(dto: AnnouncementDto) {
        return {
            title: dto.title.trim(),
            text: dto.text?.trim() ?? '',
            youtubeUrl: blankToNull(dto.youtubeUrl),
            linkUrl: blankToNull(dto.linkUrl),
            linkLabel: blankToNull(dto.linkLabel),
            locale: dto.locale ?? null,
            isActive: dto.isActive ?? false,
        };
    }
}
