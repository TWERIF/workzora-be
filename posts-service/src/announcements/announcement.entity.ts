import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'announcements', schema: 'post' })
export class Announcement {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ type: 'varchar', length: 160 })
    title!: string;

    @Column({ type: 'text', default: '' })
    text!: string;

    @Column({ type: 'varchar', length: 300, nullable: true })
    youtubeUrl!: string | null;

    @Column({ type: 'varchar', length: 300, nullable: true })
    linkUrl!: string | null;

    @Column({ type: 'varchar', length: 60, nullable: true })
    linkLabel!: string | null;

    @Column({ type: 'varchar', length: 2, nullable: true })
    locale!: string | null;

    @Column({ default: false })
    isActive!: boolean;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;
}
