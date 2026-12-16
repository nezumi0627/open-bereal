/**
 * Minimal ambient types for `bun:test`.
 *
 * The repo does not install `bun-types` (package.json is frozen), so
 * `tsc` cannot resolve `bun:test` on its own. This declaration covers
 * exactly the API surface used by the tests in this directory; the
 * runtime behaviour is provided by Bun itself.
 */
declare module "bun:test" {
  export interface Expect {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeNull(): void;
    toBeUndefined(): void;
    toBeDefined(): void;
    toBeInstanceOf(expected: unknown): void;
    toThrow(expected?: string | RegExp): void;
    toContain(expected: unknown): void;
    toMatch(expected: string | RegExp): void;
    toBeGreaterThan(expected: number): void;
    toBeGreaterThanOrEqual(expected: number): void;
    toBeLessThanOrEqual(expected: number): void;
    toHaveLength(length: number): void;
    readonly not: Expect;
  }

  export function expect(actual: unknown): Expect;

  export type TestFn = () => void | Promise<void>;

  export const test: (name: string, fn: TestFn) => void;
  export const describe: (name: string, fn: TestFn) => void;
  export function beforeEach(fn: TestFn): void;
  export function afterEach(fn: TestFn): void;
}
