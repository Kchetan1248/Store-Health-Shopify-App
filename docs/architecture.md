# System Architecture

## Overview
Store Health is a modern, embedded Shopify application. It continuously analyzes product catalogs to identify health issues and uses AI to recommend fixes, enabling merchants to manage their catalog quality at scale.

## Core Technologies
*   **Framework:** Remix (Shopify App Template)
*   **Language:** TypeScript
*   **Database:** SQLite via Prisma (switch the `provider` in `prisma/schema.prisma` to `postgresql` for production)
*   **ORM:** Prisma
*   **UI Library:** Shopify Polaris + Tailwind CSS
*   **Queue System (planned):** BullMQ (Redis) / Upstash QStash

## High-Level Data Flow

```mermaid
graph TD
    A[Shopify Admin/Merchant] <-->|Embedded UI/GraphQL| B(Remix Server)
    C[Shopify Webhooks] -->|Product Updates| B
    B <-->|ORM| D[(PostgreSQL)]
    B -->|Enqueue Task| E[Job Queue]
    E -->|Process Background Job| F[Product Analyzer & Rule Engine]
    F <-->|AI Generation| G[AI Provider Abstraction]
    F -->|Write Analysis| D
```

## Job Processing & Queues
Processing AI requests inside standard HTTP requests or webhook endpoints is dangerous due to timeout limits (Shopify requires webhooks to respond in < 5 seconds).
*   **Webhook Handling:** A webhook is received, immediately returns 200 OK, and pushes the payload to the Queue.
*   **Bulk Operations:** Generating AI descriptions for 500 products will create 500 independent background jobs.

## Shopify Integration
*   **App Bridge:** Used for embedding the UI directly inside the Shopify Admin.
*   **GraphQL Admin API:** Used for fetching detailed product data, media, and metafields.
*   **REST Admin API:** (Fallback, though GraphQL is heavily preferred).
*   **Webhooks:** Subscribing to `products/create`, `products/update`, and `products/delete`.

## Frontend Architecture
*   Server-Side Rendered (SSR) using Remix loaders.
*   Data mutations via Remix actions.
*   Component-driven design using Shopify Polaris to ensure native look-and-feel.
*   Context/State management strictly limited to UI state (server state is managed by Remix).
