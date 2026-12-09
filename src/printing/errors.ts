/** The job printed on its own printer but not on one of its clones. It must not be sent again. */
export class CloneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloneError';
  }
}
