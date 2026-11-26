import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';
import { MediaModule } from '../media/media.module';
import { ConnectionsService } from './connections.service';
import { InviteService } from './invite.service';
import { ConnectionsController } from './connections.controller';
import { PublicInviteController } from './public-invite.controller';
import { PublicConnectionsController } from './public-connections.controller';

@Module({
  imports: [AuthModule, StorageModule, MediaModule],
  controllers: [
    ConnectionsController,
    PublicInviteController,
    PublicConnectionsController,
  ],
  providers: [ConnectionsService, InviteService],
})
export class ConnectionsModule {}
