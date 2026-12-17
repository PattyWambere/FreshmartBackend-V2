/**
 * Creates a standardized HTTP error with status code.
 */
function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function notFoundHandler(req, res) {
  res.status(404).json({
    error: `V2 endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[V2-API] Server error:', err);
  }
  res.status(status).json({
    error: err.message || 'Internal server error',
  });
}

module.exports = {
  createHttpError,
  notFoundHandler,
  errorHandler,
};
