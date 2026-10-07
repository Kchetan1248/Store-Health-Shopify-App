# Database Architecture

## Overview
The application uses PostgreSQL with Prisma ORM. The schema is designed to track product health, store merchant rules, and maintain strict audit logs for all AI-driven changes.

## Core Entities

### Store
Manages the Shopify installation and authentication.
*   `id` (String, UUID)
*   `shop` (String, Unique) - e.g., mystore.myshopify.com
*   `accessToken` (String) - Encrypted offline token
*   `isActive` (Boolean)
*   `installedAt` (DateTime)

### Product
A cached, lightweight representation of a Shopify product for quick reference.
*   `id` (String, UUID)
*   `storeId` (Relation -> Store)
*   `shopifyId` (String, Unique per store)
*   `title` (String)
*   `updatedAt` (DateTime)

### ProductAnalysis
The result of scoring a product at a specific point in time.
*   `id` (String, UUID)
*   `productId` (Relation -> Product)
*   `scoreOverall` (Integer, 0-100)
*   `scoreContent` (Integer, 0-100)
*   `scoreSeo` (Integer, 0-100)
*   `scoreImages` (Integer, 0-100)
*   `analyzedAt` (DateTime)

### ProductRule
Merchants can define custom validation rules.
*   `id` (String, UUID)
*   `storeId` (Relation -> Store)
*   `name` (String) - e.g., "Furniture Needs Dimensions"
*   `condition` (JSON) - Logic representation (e.g., category == 'Furniture')
*   `targetField` (String) - e.g., 'description'
*   `severity` (Enum: CRITICAL, WARNING, RECOMMENDATION)
*   `isActive` (Boolean)

### ProductIssue
Detected violations of standard rules or merchant rules.
*   `id` (String, UUID)
*   `analysisId` (Relation -> ProductAnalysis)
*   `ruleId` (Relation -> ProductRule, Optional)
*   `field` (String) - Which field failed
*   `message` (String) - User-friendly explanation
*   `severity` (Enum: CRITICAL, WARNING, RECOMMENDATION)
*   `status` (Enum: OPEN, IGNORED, RESOLVED)

### ProductRecommendation
An AI-generated fix for a specific issue.
*   `id` (String, UUID)
*   `issueId` (Relation -> ProductIssue)
*   `suggestedValue` (Text) - The proposed change
*   `aiConfidence` (Float) - 0.0 to 1.0
*   `status` (Enum: PENDING, APPROVED, REJECTED)

### AuditLog
Immutable record of changes.
*   `id` (String, UUID)
*   `storeId` (Relation -> Store)
*   `entity` (String) - e.g., 'Product'
*   `entityId` (String)
*   `action` (String) - e.g., 'UPDATE_DESCRIPTION'
*   `beforeState` (JSON)
*   `afterState` (JSON)
*   `triggeredBy` (Enum: MERCHANT, AUTOMATION)
*   `timestamp` (DateTime)
