# WorkZora — Backend

Backend of WorkZora, a freelance marketplace where clients post projects and freelancers send proposals. Payments go through escrow: the client's money is held until the work is accepted, then paid out to the freelancer's wallet.

The system is a set of NestJS microservices behind an API gateway. Services talk to each other over RabbitMQ; the repository also contains the admin panel.

## Architecture

```
Web app / Admin panel
        │ HTTPS, WebSocket
        ▼
   API gateway (NestJS) ── REST + Swagger, auth, rate limiting, chat over Socket.IO, Cloudinary uploads
        │ RabbitMQ (request/response and events, a queue per service)
        ▼
 auth · user · project · bids · escrow · kyc · search · posts · support · notification · email
        │
 PostgreSQL · Redis
```

| Service | Responsibility |
|---|---|
| `api-gateway` | Single entry point: REST API, Swagger, JWT in cookies, rate limiting, chat WebSocket, file uploads |
| `auth-service` | Registration, login, Google sign-in, refresh tokens, email confirmation, password reset |
| `user-service` | Profiles, client/freelancer roles and role switching, portfolio, reviews, blocking users, saved cards (encrypted) |
| `project-service` | Projects and their lifecycle (open, awaiting payment, completed, closed, featured), categories, project chat |
| `bids-service` | Freelancer proposals on projects |
| `escrow` | Payment invoices through monobank acquiring, held funds, disputes and their resolution, wallet and withdrawals |
| `kyc-service` | Identity verification requests and their review |
| `search-service` | Full-text search in PostgreSQL (`tsvector` with weighted title, teaser and tags) |
| `posts-service` | Help center: categories and articles, feedback on articles |
| `support-service` | Support tickets with messages, admin replies and stats |
| `notification-service` | In-app notifications, unread counters |
| `email-service` | Transactional emails through SendPulse |
| `admin-panel` | React admin: projects, categories, KYC, support, help articles, chats, payments and withdrawals, stats |

## Key features

- **Escrow payments**: a monobank invoice is created for the project; a webhook and a reconciliation cron job move it through the states `CREATED → HELD → CAPTURED → PAID_OUT`, with `DISPUTED`, `REFUNDED` and `EXPIRED` branches. The client confirms the work or opens a dispute, an admin resolves it
- **Wallet and withdrawals** for freelancers, reviewed in the admin panel
- **Real-time chat** for each project with file uploads and read receipts
- **Google sign-in** and email confirmation codes stored in Redis with a TTL
- **Roles**: one account can switch between client and freelancer (with a configurable cooldown)
- **Reviews, portfolio, blocking**, public stats and top lists of clients, freelancers and projects
- **Card data** encrypted with a dedicated key (`CARD_ENCRYPTION_KEY`)
- **Rate limiting** on the gateway (`@nestjs/throttler`) and request validation

## Tech stack

NestJS · TypeScript · RabbitMQ (`@nestjs/microservices`) · PostgreSQL · TypeORM · Redis · Socket.IO · Passport JWT · Google Auth · monobank API · SendPulse · Cloudinary · Swagger · Docker Compose · GitHub Actions
Admin panel: React · Vite · TanStack Query / Form · Radix UI · Tiptap

## Getting started

```bash
cp .env.example .env   # fill in the values
docker compose -f docker-compose.dev.yml up -d --build
```

The gateway port comes from `.env`; Swagger is at `/docs`. RabbitMQ, PostgreSQL and Redis are published only on `127.0.0.1`.

Main variables (see `.env.example` for all of them):

| Variable | Description |
|---|---|
| `POSTGRES_*`, `REDIS_*`, `RABBITMQ_URL` | Infrastructure |
| `JWT_SECRET`, `GOOGLE_CLIENT_ID` | Auth |
| `MONO_API`, `MONO_WEBHOOK_URL` | monobank acquiring for escrow |
| `SENDPULSE_*` | Emails |
| `CLOUDINARY_*` | File uploads |
| `CARD_ENCRYPTION_KEY` | 32-byte key for card data |
| `FRONTEND_URL`, `ROLE_SWITCH_DAYS` | Frontend address, cooldown for role switching |

## Deployment

On every push to `main`, GitHub Actions writes `.env` from a repository secret, copies the project to the VPS and rebuilds the containers with Docker Compose.
