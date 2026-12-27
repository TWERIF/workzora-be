import { AnnouncementsController } from './announcements.controller';
import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { ChatModule } from '../chat/chat.module';
import { rmqClient } from '../common/rmq';
import { HelpController } from './help.controller';
import { PostsController } from './posts.controller';

@Module({
  imports: [ClientsModule.register([rmqClient('POSTS_SERVICE'), rmqClient('SEARCH_SERVICE'), rmqClient('USER_SERVICE'), rmqClient('NOTIFICATIONS_SERVICE')]), ChatModule],
  controllers: [PostsController, HelpController, AnnouncementsController],
})
export class PostsModule {}
