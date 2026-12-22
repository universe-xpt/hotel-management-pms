export function formatAuthUpstreamError(
  status: number,
  body: { message?: string; error?: string } | null,
  fallbackAuthMessage: string,
): string {
  const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';

  if (status >= 500) {
    if (
      /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket|database|neon/i.test(rawMessage) ||
      !rawMessage ||
      rawMessage === 'Something went wrong on our side' ||
      rawMessage === 'Internal server error'
    ) {
      return 'Unable to reach the hotel database right now. Check your internet/DNS settings (e.g. switch DNS to 8.8.8.8) and try again.';
    }
    return rawMessage;
  }

  return rawMessage || fallbackAuthMessage;
}
