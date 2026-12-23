import { defineConfig } from 'prisma/config';
export default defineConfig({ schema: 'prisma/schema.prisma', migrations: { path: 'prisma/migrations' }, datasource: { url: process.env.P7_URL ?? 'postgres://chronos:chronos@127.0.0.1:54866/p7' } });
