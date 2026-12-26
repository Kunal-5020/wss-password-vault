import serverlessExpress from '@codegenie/serverless-express';
import type { Callback, Context, Handler } from 'aws-lambda';
import { createVaultApp } from './app.factory';

let cachedHandler: Handler | null = null;

async function bootstrapLambda(): Promise<Handler> {
  const app = await createVaultApp();
  await app.init();
  const expressApp = app.getHttpAdapter().getInstance();
  return serverlessExpress({ app: expressApp });
}

export const handler = async (event: unknown, context: Context, callback: Callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  if (!cachedHandler) {
    cachedHandler = await bootstrapLambda();
  }
  return cachedHandler(event, context, callback);
};
