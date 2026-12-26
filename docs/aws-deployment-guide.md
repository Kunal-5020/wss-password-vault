# AWS Live Deployment Guide (Region: `ap-south-1`, Profile: `wss-amplify`)

## 1. Architecture Summary for `password-vault-app`
- **Mobile App (`mobile-app/`):** Expo / React Native APK / AAB distributed via Expo Go (dev) or Google Play / Apple App Store (`EXPO_PUBLIC_API_BASE_URL` points to HTTPS backend).
- **Zero-Knowledge Sync API (`server/`):** NestJS + Prisma REST API storing encrypted blobs, profile metadata, and stateless k-anonymity breach proxy & ephemeral OCR (`Amazon Textract` in `ap-south-1`).
- **Database:** Amazon Managed PostgreSQL (Amplify Gen 3 managed Postgres backend or Amazon RDS for PostgreSQL in `ap-south-1`).
- **Authentication:** Zero-knowledge `authVerifier` + optional **Google Sign-In** (`POST /api/v1/zk-vault/oauth/google` with `GOOGLE_CLIENT_ID` or Amazon Cognito User Pool federation).

---

## 2. Step-by-Step AWS Launch (`ap-south-1`)

> Confirm before running cloud-creation or production deploy commands.

1. **Verify AWS CLI project session (`wss-amplify`):**
   ```powershell
   aws sts get-caller-identity --profile wss-amplify
   aws freetier get-account-plan-state --profile wss-amplify
   aws amplifygen3 app list --profile wss-amplify --region ap-south-1
   ```
2. **Initialize Amplify Gen 3 Backend with Managed Postgres & Google Sign-In:**
   - Provision PostgreSQL database and obtain `DATABASE_URL` (with `?sslmode=require`).
   - Run production database migrations:
     ```powershell
     npx prisma migrate deploy --schema=server/prisma/schema.prisma
     ```
3. **Configure Environment Secrets (NEVER commit `.env`):**
   - Set `SESSION_SECRET` (>= 32 random hex chars)
   - Set `NODE_ENV="production"`
   - Set `WEB_ORIGIN="https://workspace.websocialstudio.com"`
   - Set `GOOGLE_CLIENT_ID="<your-google-oauth-client-id>.apps.googleusercontent.com"`
   - Set `USE_AWS_TEXTRACT="true"` and `AWS_REGION="ap-south-1"`
4. **Update Mobile Release URL & Google Play Prerequisites:**
   - Host public HTTPS **Privacy Policy** (`https://websocialstudio.com/privacy`)
   - Host public HTTPS **Account Deletion Request URL** (`https://workspace.websocialstudio.com/vault/delete-account`) required by Google Play Data Safety.
   - Build Android AAB via EAS Build with `EXPO_PUBLIC_API_BASE_URL="https://server.workspace.websocialstudio.com/api/v1"`.
