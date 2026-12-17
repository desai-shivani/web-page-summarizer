/** An error whose message is safe and useful to show to the person using the app. */
export class UserError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "UserError";
  }
}
