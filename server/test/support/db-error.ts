/**
 * Drizzle wraps driver errors ("Failed query: …"); the violated constraint name lives in
 * `cause`. Resolves to "<message> | <cause message>" of the rejection, or fails if it resolved.
 */
export async function dbErrorText(promise: PromiseLike<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const err = error as { message?: string; cause?: { message?: string } };
    return `${err.message ?? ''} | ${err.cause?.message ?? ''}`;
  }
  throw new Error('expected the database operation to fail, but it succeeded');
}
