import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { rmqClient } from '../common/rmq';
import { CloudinaryService } from '../cloudinary/cloudinary/cloudinary.service';
import { ProjectsController } from './projects.controller';

@Module({
  imports: [ClientsModule.register([rmqClient('PROJECT_SERVICE'), rmqClient('SEARCH_SERVICE'), rmqClient('USER_SERVICE'), rmqClient('AUTH_SERVICE'), rmqClient('NOTIFICATIONS_SERVICE')])],
  controllers: [ProjectsController],
  providers: [CloudinaryService],
})
export class ProjectsModule {}
