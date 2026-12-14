export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
// Shorthand for "the request isn't allowed / is wrong", with a message the customer can read.
export const fail = (message: string, status = 400): never => { throw new AppError(status, message); };
