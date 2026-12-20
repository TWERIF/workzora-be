import { Module } from '@nestjs/common';
import { RewardsModule } from './common/rewards';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BidsModule } from './bids/bids.module';

@Module({
  imports: [
    RewardsModule,
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: 'postgres',
        ...(process.env.NEON_URL
          ? { url: process.env.NEON_URL, ssl: true }
          : {
              host: process.env.POSTGRES_HOST || 'postgres',
              port: Number(process.env.POSTGRES_PORT) || 5432,
              username: process.env.POSTGRES_USER,
              password: process.env.POSTGRES_PASSWORD,
              database: process.env.POSTGRES_DB,
            }),
        extra: { max: Number(process.env.POSTGRES_POOL_MAX) || 5 },
        autoLoadEntities: true,
        synchronize: true,
      }),
      dataSourceFactory: async (options) => {
        if (!options) throw new Error('Invalid options passed');

        const initDataSource = new DataSource({
          ...options,
          synchronize: false,
        });

        await initDataSource.initialize();

        const schemas = ['bid'];
        for (const schema of schemas) {
          await initDataSource.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
        }

        await initDataSource.destroy();

        const dataSource = new DataSource(options);
        return await dataSource.initialize();
      },
    }),

    BidsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule { }