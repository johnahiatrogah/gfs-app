// One error type for the whole API. Every error body is { code, message }.
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const badRequest = (message, code = 'VALIDATION_FAILED') => new ApiError(400, code, message);
const unauthorized = (message = 'Sign in again.') => new ApiError(401, 'UNAUTHENTICATED', message);
const forbidden = (message = 'Your role cannot perform this action.', code = 'FORBIDDEN') => new ApiError(403, code, message);
const notFound = (message = 'Record not found.') => new ApiError(404, 'NOT_FOUND', message);
const conflict = (code, message) => new ApiError(409, code, message);

function errorHandler(err, req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ code: err.code, message: err.message });
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ code: 'PHOTO_TOO_LARGE', message: 'Photo must be 5 MB or smaller.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ code: 'MALFORMED_JSON', message: 'Request body is not valid JSON.' });
  }
  // SQLite error code 5 (SQLITE_BUSY): another write held the database for too long.
  if (err && err.code === 'ERR_SQLITE_ERROR' && err.errcode === 5) {
    return res.status(503).json({ code: 'TEMPORARILY_UNAVAILABLE', message: 'Try again shortly.' });
  }
  console.error(err);
  return res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' });
}

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, errorHandler };
