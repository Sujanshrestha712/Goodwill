// Wraps an async route handler so a thrown error or rejected promise reaches
// Express's error-handling middleware (server.js's generic 500 handler)
// instead of becoming an unhandled rejection that crashes the whole process.
// Express 4 does not do this automatically for async handlers (Express 5 does).
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
