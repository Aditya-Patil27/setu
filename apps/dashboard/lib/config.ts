/**
 * Runtime configuration, read on every call.
 *
 * Every page is rendered per request, so reading the environment lazily lets
 * one image run against any gateway without a rebuild. 127.0.0.1 rather than
 * localhost for the same reason the console uses it: localhost resolves to ::1
 * first on a dual-stack host, and the services bind IPv4 only.
 */
export const gatewayUrl = (): string => process.env.GATEWAY_URL ?? 'http://127.0.0.1:3000';
export const prometheusUrl = (): string => process.env.PROMETHEUS_URL ?? 'http://127.0.0.1:9090';
export const natsUrl = (): string => process.env.NATS_URL ?? 'nats://127.0.0.1:4222';
/** The project API key. Server-side only: it must never reach the browser. */
export const setuKey = (): string => process.env.SETU_KEY ?? '';
