/**
 * Tests for environment configuration.
 *
 * Covers getEnvironment(), isProduction(), isDevelopment() behavior
 * including case-insensitive matching and undefined/unrecognized defaults.
 */

import { describe, it, expect } from 'vitest';
import { getEnvironment, isProduction, isDevelopment, isExplicitlyNonProduction } from '../environment';

describe('getEnvironment', () => {
  it('returns "production" for ENVIRONMENT="production"', () => {
    expect(getEnvironment({ ENVIRONMENT: 'production' })).toBe('production');
  });

  it('returns "staging" for ENVIRONMENT="staging"', () => {
    expect(getEnvironment({ ENVIRONMENT: 'staging' })).toBe('staging');
  });

  it('returns "development" for ENVIRONMENT="development"', () => {
    expect(getEnvironment({ ENVIRONMENT: 'development' })).toBe('development');
  });

  it('returns "development" when ENVIRONMENT is undefined', () => {
    expect(getEnvironment({})).toBe('development');
    expect(getEnvironment({ ENVIRONMENT: undefined })).toBe('development');
  });

  it('returns "development" for unrecognized values', () => {
    expect(getEnvironment({ ENVIRONMENT: 'test' })).toBe('development');
    expect(getEnvironment({ ENVIRONMENT: 'local' })).toBe('development');
    expect(getEnvironment({ ENVIRONMENT: '' })).toBe('development');
  });

  // H2 fix: case-insensitive matching prevents silent fallback to development
  it('handles case-insensitive ENVIRONMENT values', () => {
    expect(getEnvironment({ ENVIRONMENT: 'Production' })).toBe('production');
    expect(getEnvironment({ ENVIRONMENT: 'PRODUCTION' })).toBe('production');
    expect(getEnvironment({ ENVIRONMENT: 'Staging' })).toBe('staging');
    expect(getEnvironment({ ENVIRONMENT: 'STAGING' })).toBe('staging');
    expect(getEnvironment({ ENVIRONMENT: 'DEVELOPMENT' })).toBe('development');
    expect(getEnvironment({ ENVIRONMENT: 'Development' })).toBe('development');
  });
});

describe('isProduction', () => {
  it('returns true only for production', () => {
    expect(isProduction({ ENVIRONMENT: 'production' })).toBe(true);
    expect(isProduction({ ENVIRONMENT: 'Production' })).toBe(true);
    expect(isProduction({ ENVIRONMENT: 'PRODUCTION' })).toBe(true);
  });

  it('returns false for non-production', () => {
    expect(isProduction({ ENVIRONMENT: 'development' })).toBe(false);
    expect(isProduction({ ENVIRONMENT: 'staging' })).toBe(false);
    expect(isProduction({})).toBe(false);
  });
});

describe('isDevelopment', () => {
  it('returns true for development and undefined', () => {
    expect(isDevelopment({ ENVIRONMENT: 'development' })).toBe(true);
    expect(isDevelopment({ ENVIRONMENT: 'Development' })).toBe(true);
    expect(isDevelopment({})).toBe(true);
    expect(isDevelopment({ ENVIRONMENT: undefined })).toBe(true);
  });

  it('returns false for non-development', () => {
    expect(isDevelopment({ ENVIRONMENT: 'production' })).toBe(false);
    expect(isDevelopment({ ENVIRONMENT: 'staging' })).toBe(false);
  });

  it('returns true for unrecognized values (defaults to development)', () => {
    expect(isDevelopment({ ENVIRONMENT: 'test' })).toBe(true);
    expect(isDevelopment({ ENVIRONMENT: 'foobar' })).toBe(true);
  });
});

describe('isExplicitlyNonProduction', () => {
  it('returns true only for explicitly set development or staging', () => {
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'development' })).toBe(true);
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'staging' })).toBe(true);
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'Development' })).toBe(true);
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'STAGING' })).toBe(true);
  });

  it('returns false for production', () => {
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'production' })).toBe(false);
  });

  it('returns false when ENVIRONMENT is unset (fail-closed)', () => {
    expect(isExplicitlyNonProduction({})).toBe(false);
    expect(isExplicitlyNonProduction({ ENVIRONMENT: undefined })).toBe(false);
  });

  it('returns false for unrecognized values (fail-closed)', () => {
    expect(isExplicitlyNonProduction({ ENVIRONMENT: 'test' })).toBe(false);
    expect(isExplicitlyNonProduction({ ENVIRONMENT: '' })).toBe(false);
  });
});
