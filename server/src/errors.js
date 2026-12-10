export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Stop the request with a status code and a message the user can read.
export function fail(status, message) {
  throw new HttpError(status, message);
}
