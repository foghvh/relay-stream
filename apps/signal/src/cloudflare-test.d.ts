declare module 'cloudflare:test' {
  export function runInDurableObject<T>(
    stub: DurableObjectStub,
    callback: (
      instance: T,
      state: DurableObjectState,
    ) => unknown | Promise<unknown>,
  ): Promise<unknown>;
}
