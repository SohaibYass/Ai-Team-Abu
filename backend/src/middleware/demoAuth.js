import { AppError } from '../services/errors.js';

export function requireAuth(request, _response, next) {
  if (!request.session?.ownerId) return next(new AppError(401, 'AUTH_REQUIRED', 'Sign in before starting a session.'));
  next();
}

export function allowsPrivateDemo(config, request) {
  // Serve replaces identity headers and is the only web proxy to this loopback app.
  return config.privateDemoMode && request.secure && Boolean(request.get('Tailscale-User-Login')?.trim());
}

export function requirePasswordAuth(request, response, next) {
  if (request.session?.demoOnly) return next(new AppError(403, 'PASSWORD_REQUIRED', 'Sign in with the password to view appointments.'));
  requireAuth(request, response, next);
}

export function requireOrigin(allowedOrigins) {
  return (request, _response, next) => {
    if (!allowedOrigins.includes(request.get('Origin'))) {
      return next(new AppError(403, 'ORIGIN_REJECTED', 'Request origin is not allowed.'));
    }
    next();
  };
}
