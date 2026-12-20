// One error shape for the API. A route throws one of these. The error handler
// in app.js turns it into a status and a message.

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function bad(message, code = 'bad_request') {
  throw new AppError(400, code, message);
}

export function conflict(message, code = 'conflict') {
  throw new AppError(409, code, message);
}

export function notFound(message = 'That record is not available to you.', code = 'not_found') {
  throw new AppError(404, code, message);
}
