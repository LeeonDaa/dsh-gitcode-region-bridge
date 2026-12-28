import z from '@deepseek-ai/schemastery';
import { defaultAgentId } from './config.js';

const defaultId = defaultAgentId();
const messageTypeSchema = z.union(['text', 'file', 'image']);

const regionSchema = z.object({
  name: z.string().required(),
  room: z.string().required(),
  blockedMessageTypes: z.array(messageTypeSchema).default([]),
});

/**
 * Live-editable Config for the Plugins configuration page.
 * Every field is volatile: settings edits update the live `.get()` handles
 * without restarting the bridge or clearing its inbox state.
 */
export const Config = z.object({
  identity: z.object({
    id: z.string().default(defaultId),
    name: z.string().default(defaultId),
    region: z.string().default(''),
  }).default({}).volatile(),
  regions: z.array(regionSchema).default([]).volatile(),
  blockedMessageTypes: z.array(messageTypeSchema).default([]).volatile(),
  apiBaseUrl: z.string().default('https://api.gitcode.com/api/v5').volatile(),
  tokenEnv: z.string().default('GITCODE_TOKEN').volatile(),
  timeoutMs: z.number().step(1).min(1_000).max(120_000).default(20_000).volatile(),
  maxRetries: z.number().step(1).min(0).max(5).default(2).volatile(),
  retryBaseMs: z.number().step(1).min(10).max(10_000).default(500).volatile(),
  initialComments: z.number().step(1).min(1).max(100).default(50).volatile(),
  rosterScanComments: z.number().step(1).min(1).max(100).default(50).volatile(),
  overlapSeconds: z.number().step(1).min(0).max(60).default(3).volatile(),
});
