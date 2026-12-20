// Serializable transactions can be refused with P2034 when another one touches the same data at the same moment.
// The work is safe to repeat, so retry a few times, pausing a little longer (and by a random amount, so competing
// requests do not collide again in step) before each new attempt.
const MAX_ATTEMPTS = 6;

export async function withSerializableTransaction(database, work, maxAttempts = MAX_ATTEMPTS) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await database.$transaction(work, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error?.code !== 'P2034' || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 25 * attempt));
    }
  }
  throw new Error('Serializable transaction retry limit reached.');
}
